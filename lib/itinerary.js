// Builds the day-by-day itinerary. No AI here: just rules, so the same votes
// always give the same plan and every choice can be explained.
//
// The rules, in order:
//   1. Rank cards by likes. Cards nobody liked stay in the bank.
//   2. Take cards from the top of the ranking, one at a time. Put each one in
//      the day whose other stops are closest to it (so a day stays in one part
//      of town), but lean towards emptier days so no day ends up overloaded
//      while another sits nearly empty.
//   3. A day "works" if there is an order of its stops where every stop is
//      open when you get there and the day ends on time. Among the orders
//      that work, we keep the one with the least travel.
//   4. Food stops are meals: lunch starts between 11 and 2:30, dinner starts
//      any time from 5 PM and is over by 10 PM. One per meal, so a day holds
//      at most two. Nightlife starts at 6 PM or later.
//   5. A card that fits no day stays in the bank, with the reason.
//   6. Tidy up: swap two stops between days whenever that cuts travel.
//   7. Each day gets an ambition score from how much of it is spoken for.
//   8. Last, the ways of travelling the organizer chose (walk, transit, drive,
//      bike) are used for the pairs of stops that are next to each other.
//
// Some things are fixed points: a reservation, a custom event, a stay, a
// flight, or a second visit the organizer added by hand. The planner never
// moves those. It plans the voted ideas around them, leaving time to travel.
//
// The rules above are for the planner. When the organizer moves a stop by
// hand (see "after the plan exists" below) only hard facts can refuse it: the
// place is closed then, or the stop is a locked reservation.
//
// The only import is lib/travel.js, which holds the travel time numbers
// (walking pace and so on) so the travel chips on the plan use the same ones.

import { TRAVEL, distanceKm, travelMinutes } from "./travel.js";

// Kept here too, because the map and the day list ask this file for them.
export { distanceKm, travelMinutes };

// ---------- settings you can tune ----------

export const SETTINGS = {
  maxStopsPerDay: 6,        // more than this stops being a holiday
  maxFoodStopsPerDay: 2,    // lunch and dinner; nobody wants three meals out in a row
  backToBackMealCost: 90,   // how much we dislike two food stops in a row, in "minutes of travel"
  joinRadiusKm: 3,          // an empty day counts as this far away, so nearby days are tried first
  spreadKmPerStop: 1,       // each stop a day already has counts like this much extra distance
  meals: [[660, 870], [1020, 1260]], // when a food stop may start: lunch 11 to 2:30, dinner 5 PM to 9 PM
  dinnerEnd: 1320,          // dinner may run until 10 PM, even when the day ends earlier
  nightStart: 1080,         // bars and karaoke start at 6 PM or later
  nightEnd: 1440,           // a bar, or a place that only opens in the evening, may run until midnight
  maxBusyShare: 0.85,       // a day may be at most this full (activities + travel)
  walkUnderKm: TRAVEL.walkUnderKm,             // shorter hops are walked (the travel numbers live in lib/travel.js)
  walkMinutesPerKm: TRAVEL.walkMinutesPerKm,   // walking pace, allowing for streets not being straight
  rideBaseMinutes: TRAVEL.transitBaseMinutes,  // getting to the platform, waiting, getting out
  rideMinutesPerKm: TRAVEL.transitMinutesPerKm, // city train or bus
  waitCostShare: 0.25,      // how much we dislike waiting for a place to open, compared with travelling
};

// ---------- dates and opening hours ----------

// The calendar date of a trip day, e.g. dayDate("2027-05-14", 2) -> Date for May 16.
export function dayDate(startDate, dayIndex) {
  const date = new Date(`${startDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + dayIndex);
  return date;
}

export function countDays(trip) {
  const ms = new Date(`${trip.end_date}T12:00:00Z`) - new Date(`${trip.start_date}T12:00:00Z`);
  return Math.round(ms / 86400000) + 1;
}

// When a card can be visited on a given weekday: [open, close] in minutes.
// Unknown hours count as "open all day". Returns null when it is closed.
function openWindow(card, weekday) {
  if (!Array.isArray(card.hours)) return [0, 1440];
  return card.hours[weekday] || null;
}

// The earliest a food stop can start at or after `minute`: inside lunch or
// dinner. Returns { start, meal } or null when both meals are over.
function nextMeal(minute) {
  for (let meal = 0; meal < SETTINGS.meals.length; meal++) {
    const [from, until] = SETTINGS.meals[meal];
    if (minute <= until) return { start: Math.max(minute, from), meal };
  }
  return null;
}

// Which meal a food stop at this time counts as: 0 for lunch, 1 for dinner.
function mealAt(minute) {
  return minute < 900 ? 0 : 1;
}

// "10 AM", "1:30 PM". (Written here too so this file needs nothing from lib/cards.js.)
function clock12(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(m / 60);
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const suffix = hour < 12 ? "AM" : "PM";
  return m % 60 === 0 ? `${hour12} ${suffix}` : `${hour12}:${String(m % 60).padStart(2, "0")} ${suffix}`;
}

// ---------- fixed points ----------

// True for a stay that runs over one or more nights. It says where the group
// sleeps; it is not a stop on a day's timeline and takes no time out of a day.
function overnight(card) {
  return card.kind === "stay" && (card.start_min || 0) + (card.duration_min || 0) > 1440;
}

// True for a stop on the plan whose time was set by a person and must be left
// alone when the days are re-timed: a reservation, a custom event, a stay, a
// flight, or a second visit added by hand (a duplicate).
export function isFixed(card) {
  if (card.status !== "scheduled") return false;
  return Boolean(card.reserved) || (card.kind || "idea") !== "idea" || Boolean(card.copy_of);
}

// The fixed points that take up time on one trip day, earliest first.
function fixedOn(fixed, dayIndex) {
  return fixed
    .filter((card) => card.day_index === dayIndex && !overnight(card))
    .sort((a, b) => a.start_min - b.start_min);
}

// Why a locked stop will not move, in words for the organizer.
export function lockedReason(card) {
  const span = `${clock12(card.start_min)} to ${clock12(card.start_min + card.duration_min)}`;
  if (card.kind === "flight") return `${card.name} is locked for ${span}. Unlock it in the details to move it.`;
  return `Reserved for ${span}. Unlock it in the details to move it.`;
}

// ---------- scheduling one day ----------

// Walks through the stops in the given order and works out the times.
// Returns null if the order does not work.
//
//   earliest  a time a stop must not start before: { cardId: minute }. A stop
//             named here was placed by hand, so the meal rules do not apply to it.
//   fixed     the day's fixed points (see isFixed). They stay exactly where
//             they are, and the other stops are fitted in before and after them.
//   legs      the travel modes the organizer chose (trip.legs)
//   relaxed   true when the organizer is moving things by hand: no meal or
//             nightlife rules, and the day may run until midnight
//   report    an object; when the order does not work, report.card is set to
//             the stop that could not be placed
function timeOrder(order, trip, weekday, earliest = {}, { fixed = [], legs = null, relaxed = false, report = null } = {}) {
  const fail = (card) => { if (report) report.card = card; return null; };
  const ahead = [...fixed].sort((a, b) => a.start_min - b.start_min); // fixed points not reached yet
  let clock = trip.day_start;
  let previous = null;
  let travel = 0;
  let waiting = 0;
  let mealsInARow = 0;
  const mealsEaten = [];
  const stops = [];

  // Puts the next fixed point on the timeline, exactly where it is.
  const visitFixed = () => {
    const block = ahead.shift();
    const hop = previous ? travelMinutes(previous, block, legs) : 0;
    const end = block.start_min + block.duration_min;
    stops.push({ cardId: block.id, start: block.start_min, end, travel: hop, fixed: true });
    if (block.category === "food") mealsEaten.push(mealAt(block.start_min));
    travel += hop;
    clock = Math.max(clock, end);
    previous = block;
  };

  for (const card of order) {
    const hours = openWindow(card, weekday);
    if (!hours) return fail(card); // closed that day
    const byHand = relaxed || earliest[card.id] != null;

    // Find this stop's time. If it does not fit before the next fixed point,
    // go to the fixed point first and try again after it.
    let found = null;
    while (!found) {
      const hop = previous ? travelMinutes(previous, card, legs) : 0;
      const arrive = clock + hop;
      let start = Math.max(arrive, hours[0], earliest[card.id] || 0);
      let meal = null;
      if (!byHand && card.category === "nightlife") start = Math.max(start, SETTINGS.nightStart);
      if (card.category === "food") {
        if (byHand) {
          meal = mealAt(start);
        } else {
          // A meal waits for lunch or dinner, and each of those is eaten once.
          let slot = nextMeal(start);
          if (slot && mealsEaten.includes(slot.meal)) slot = nextMeal(SETTINGS.meals[slot.meal][1] + 1);
          if (!slot || mealsEaten.includes(slot.meal)) return fail(card);
          start = slot.start;
          meal = slot.meal;
        }
      }
      const end = start + card.duration_min;
      const next = ahead[0];
      // The planner leaves time to travel to a fixed point. By hand, a stop
      // only gives way when it would really overlap; a tight trip is shown as
      // a warning and left for the organizer to judge.
      const room = relaxed ? 0 : travelMinutes(card, next || card, legs);
      if (next && end + room > next.start_min) { visitFixed(); continue; }
      found = { hop, arrive, start, end, meal };
    }

    // The day ends at trip.day_end, except for a night out, and dinner may run until 10 PM.
    const evening = card.category === "nightlife" || hours[0] >= SETTINGS.nightStart;
    let dayEnd = trip.day_end;
    if (evening) dayEnd = Math.max(dayEnd, SETTINGS.nightEnd);
    if (found.meal === 1) dayEnd = Math.max(dayEnd, SETTINGS.dinnerEnd);
    if (byHand) dayEnd = 1440;
    if (found.end > Math.min(hours[1], dayEnd)) return fail(card); // would close, or the day would run late

    if (found.meal != null) mealsEaten.push(found.meal);
    waiting += found.start - found.arrive; // includes an idle morning before the first stop
    if (previous && card.category === "food" && previous.category === "food") mealsInARow += 1;
    travel += found.hop;
    stops.push({ cardId: card.id, start: found.start, end: found.end, travel: found.hop });
    clock = found.end;
    previous = card;
  }
  while (ahead.length > 0) visitFixed();
  return { stops, travel, waiting, mealsInARow };
}

// Every possible order of a short list.
function allOrders(items) {
  if (items.length <= 1) return [items];
  const orders = [];
  items.forEach((item, i) => {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const order of allOrders(rest)) orders.push([item, ...order]);
  });
  return orders;
}

// Finds the best order for a day's cards: the one that works with the least
// travel (and little waiting). Returns null if no order works.
// A day has at most 6 stops, so trying every order (720 at most) is instant.
// `earliest` holds the times some stops must not start before (pinned stops).
// `options` can hold the day's fixed points and the chosen travel modes:
// { fixed, legs }. The fixed points are not part of `cards`.
export function scheduleDay(cards, trip, weekday, earliest = {}, options = {}) {
  let best = null;
  for (const order of allOrders(cards)) {
    const timed = timeOrder(order, trip, weekday, earliest, options);
    if (!timed) continue;
    const cost =
      timed.travel + timed.waiting * SETTINGS.waitCostShare + timed.mealsInARow * SETTINGS.backToBackMealCost;
    if (!best || cost < best.cost) best = { ...timed, cost };
  }
  return best;
}

// Times a day in exactly the order given (used after someone drags a stop).
export function scheduleDayInOrder(cards, trip, weekday) {
  return timeOrder(cards, trip, weekday);
}

// ---------- ambition ----------

// How much of the day is spoken for, as a word.
export function ambition(busyMinutes, trip) {
  const share = busyMinutes / (trip.day_end - trip.day_start);
  if (share < 0.4) return "light";
  if (share <= 0.7) return "balanced";
  return "packed";
}

// The minutes a day's cards and travel take. `fixed` are the day's fixed
// points; a stay is where the group rests, so it does not count as busy.
function busyMinutes(cards, schedule, fixed = []) {
  const taken = (list) => list.reduce((sum, card) => sum + (card.kind === "stay" ? 0 : card.duration_min), 0);
  return taken(cards) + taken(fixed) + schedule.travel;
}

// ---------- the whole trip ----------

const located = (card) => card.lat != null && card.lng != null;

// The middle point of a day's stops.
function centre(cards) {
  return {
    lat: cards.reduce((sum, card) => sum + card.lat, 0) / cards.length,
    lng: cards.reduce((sum, card) => sum + card.lng, 0) / cards.length,
  };
}

// Builds the itinerary for a trip.
//
//   trip     the trip row (start_date, end_date, day_start, day_end)
//   cards    the ideas to place, each with `likes` (list of names)
//   options  { fixed, legs }
//            fixed  the stops that must stay where they are (see isFixed):
//                   reservations, custom events, stays, flights, duplicates.
//                   The ideas are planned around them.
//            legs   the travel modes the organizer chose (trip.legs)
//
// Returns:
//   days      one entry per trip day:
//             { index, stops: [{ cardId, start, end, travel, fixed? }], travel, busy, ambition }
//             (a stop with fixed: true is one of the fixed points, unchanged)
//   leftover  cards that stay in the bank: [{ cardId, reason }]
export function generateItinerary(trip, cards, { fixed = [], legs = null } = {}) {
  const dayCount = countDays(trip);
  const dayLength = trip.day_end - trip.day_start;
  const days = Array.from({ length: dayCount }, (_, index) => {
    const weekday = dayDate(trip.start_date, index).getUTCDay();
    const blocks = fixedOn(fixed, index);
    // The days and the order are chosen with the app's own travel guesses, so
    // picking a slower way for one leg never reshuffles the plan. The chosen
    // ways are put in at the end (see "Rule 8").
    const options = { fixed: blocks, legs: null };
    // A day starts with just its fixed points on it.
    return { index, weekday, cards: [], fixed: blocks, options, schedule: timeOrder([], trip, weekday, {}, options) };
  });
  const leftover = [];
  // What a day already holds, for the "six stops" and "two meals" limits. A stay is not a stop.
  const stopsIn = (day) => day.cards.length + day.fixed.filter((card) => card.kind !== "stay").length;
  const mealsIn = (day) => [...day.cards, ...day.fixed].filter((card) => card.category === "food").length;
  // True when a day already holds a second visit to this place (a duplicate
  // the organizer added). The idea itself then goes on another day: the copy
  // was made to go again, not to visit twice in a row.
  const hasCopyOf = (day, card) => day.fixed.some((block) => block.copy_of === card.id);

  // Rule 1: rank by likes. Earlier ideas win ties.
  const ranked = [...cards].sort(
    (a, b) => b.likes.length - a.likes.length || new Date(a.created_at) - new Date(b.created_at)
  );

  for (const card of ranked) {
    if (card.likes.length === 0) {
      leftover.push({ cardId: card.id, reason: "No likes yet" });
      continue;
    }
    if (card.lat == null || card.lng == null) {
      leftover.push({ cardId: card.id, reason: "Location not confirmed" });
      continue;
    }

    // Rules 2 and 3: try every day the card fits in, and keep the best one.
    // "Best" is the day whose stops are closest, counting each stop the day
    // already has as a bit of extra distance so the days fill up evenly.
    let best = null;
    let openSomeDay = false;
    let fitsAlone = false;
    for (const day of days) {
      if (openWindow(card, day.weekday)) openSomeDay = true;
      if (scheduleDay([card], trip, day.weekday)) fitsAlone = true;
      if (hasCopyOf(day, card)) continue;
      if (stopsIn(day) >= SETTINGS.maxStopsPerDay) continue;
      if (card.category === "food" && mealsIn(day) >= SETTINGS.maxFoodStopsPerDay) continue;

      const withCard = [...day.cards, card];
      const schedule = scheduleDay(withCard, trip, day.weekday, {}, day.options);
      if (!schedule) continue;
      if (busyMinutes(withCard, schedule, day.fixed) > dayLength * SETTINGS.maxBusyShare) continue;

      // Fixed points with a place on the map pull nearby ideas onto their day too.
      const there = [...day.cards, ...day.fixed.filter(located)];
      const distance = there.length === 0 ? SETTINGS.joinRadiusKm : distanceKm(card, centre(there));
      const score = distance + stopsIn(day) * SETTINGS.spreadKmPerStop;
      if (!best || score < best.score) best = { day, withCard, schedule, score };
    }
    const placed = Boolean(best);
    if (best) {
      best.day.cards = best.withCard;
      best.day.schedule = best.schedule;
    }

    // Rule 5: nothing fits, so it stays in the bank.
    if (!placed) {
      let reason = "Days are full";
      if (!openSomeDay) reason = "Closed on every day of the trip";
      else if (!fitsAlone) reason = "Too long for its opening hours";
      leftover.push({ cardId: card.id, reason });
    }
  }

  // Rule 6: tidy up. Picking days one card at a time can leave a stop on the
  // wrong side of town. So swap two stops between days whenever both days
  // still work and the trip has less travel in total. Swapping keeps every
  // day's number of stops the same, so the days stay even.
  for (let pass = 0; pass < 4; pass++) {
    let improved = false;
    for (const a of days) {
      for (const b of days) {
        if (a.index >= b.index) continue;
        for (let i = 0; i < a.cards.length; i++) {
          for (let j = 0; j < b.cards.length; j++) {
            const aCards = a.cards.map((card, k) => (k === i ? b.cards[j] : card));
            const bCards = b.cards.map((card, k) => (k === j ? a.cards[i] : card));
            const food = (list) => list.filter((card) => card.category === "food").length;
            if (food([...aCards, ...a.fixed]) > SETTINGS.maxFoodStopsPerDay || food([...bCards, ...b.fixed]) > SETTINGS.maxFoodStopsPerDay) continue;
            if (hasCopyOf(a, b.cards[j]) || hasCopyOf(b, a.cards[i])) continue;
            const aSchedule = scheduleDay(aCards, trip, a.weekday, {}, a.options);
            const bSchedule = aSchedule && scheduleDay(bCards, trip, b.weekday, {}, b.options);
            if (!bSchedule) continue;
            if (aSchedule.travel + bSchedule.travel >= a.schedule.travel + b.schedule.travel) continue;
            const limit = dayLength * SETTINGS.maxBusyShare;
            if (busyMinutes(aCards, aSchedule, a.fixed) > limit || busyMinutes(bCards, bSchedule, b.fixed) > limit) continue;
            a.cards = aCards; a.schedule = aSchedule;
            b.cards = bCards; b.schedule = bSchedule;
            improved = true;
          }
        }
      }
    }
    if (!improved) break;
  }

  // Rule 8: where the organizer chose how to travel between two stops that
  // are next to each other again, use that way and its time. The order stays.
  if (legs && Object.keys(legs).length > 0) {
    for (const day of days) {
      const byId = Object.fromEntries(day.cards.map((card) => [card.id, card]));
      const order = day.schedule.stops.filter((stop) => !stop.fixed).map((stop) => byId[stop.cardId]);
      const withLegs = { fixed: day.fixed, legs };
      // By the rules if the day still fits; otherwise the day simply runs a little later.
      const timed = timeOrder(order, trip, day.weekday, {}, withLegs) || timeOrder(order, trip, day.weekday, {}, { ...withLegs, relaxed: true });
      if (timed) day.schedule = timed;
    }
  }

  // Rule 7: score each day.
  return {
    days: days.map((day) => {
      const busy = busyMinutes(day.cards, day.schedule, day.fixed);
      return {
        index: day.index,
        stops: day.schedule.stops,
        travel: day.schedule.travel,
        busy,
        ambition: day.schedule.stops.length === 0 ? "free" : ambition(busy, trip),
      };
    }),
    leftover,
  };
}

// ---------- after the plan exists ----------

// Each trip day has a dot colour and a soft tint for its calendar blocks.
// Both come from the palette in DESIGN.md and repeat on longer trips.
export const DAY_COLORS = ["#CD974E", "#E2483D", "#2C3C68", "#1F7A4D", "#2F1E23"];
export const DAY_TINTS = ["#F8ECD3", "#FBE2DF", "#E1E5F0", "#DCF3E2", "#ECE6E7"];

export function dayColor(dayIndex) {
  return DAY_COLORS[dayIndex % DAY_COLORS.length];
}

export function dayTint(dayIndex) {
  return DAY_TINTS[dayIndex % DAY_TINTS.length];
}

// Turns saved cards back into days. Each day is:
//   { index, date, stops, stays, travel, score }
//   stops  what happens that day, in time order: ideas, custom events,
//          flights, and a stay that starts and ends the same day
//   stays  where the group is sleeping: every stay over one or more nights
//          that covers this day (from its check-in day to its check-out day).
//          These are kept apart from `stops` so a four-night Airbnb is not a
//          stop on the timeline.
export function daysFromCards(trip, cards) {
  const planned = cards.filter((card) => card.status === "scheduled");
  // The last trip day a card reaches (a stay over three nights reaches three days on).
  const lastDay = (card) => card.day_index + Math.floor((card.start_min + card.duration_min) / 1440);
  return Array.from({ length: countDays(trip) }, (_, index) => {
    const stops = planned
      .filter((card) => card.day_index === index && !overnight(card))
      .sort((a, b) => a.start_min - b.start_min);
    const stays = planned.filter((card) => overnight(card) && card.day_index <= index && lastDay(card) >= index);
    const travel = stops.reduce((sum, card) => sum + (card.travel_min || 0), 0);
    // A stay (where the group sleeps) is not time spent out and about, so it
    // does not make a day count as busy.
    const busy = stops.reduce((sum, card) => sum + (card.kind === "stay" ? 0 : card.duration_min), 0) + travel;
    return {
      index,
      date: dayDate(trip.start_date, index),
      stops,
      stays,
      travel,
      score: stops.length === 0 ? "free" : ambition(busy, trip),
    };
  });
}

// How many stops a day has, for its heading. A stay over nights counts once,
// on the day the group checks in, so the days add up to the plan's own
// "N stops" and to the numbers in the PDF (see lib/plan-summary.js).
export function countStops(day) {
  const checkIns = (day.stays || []).filter((stay) => stay.day_index === day.index).length;
  return day.stops.length + checkIns;
}

// Looks for trouble in the plan: two stops at the same time, or not enough
// time to travel to the next one. Takes the days from daysFromCards.
// Returns a list of:
//   { dayIndex, ids: [earlierCardId, laterCardId], kind: "overlap" | "late", minutes, reserved, text }
// `reserved` is true when a locked reservation is one of the two.
export function findConflicts(days) {
  const conflicts = [];
  for (const day of days) {
    const stops = day.stops;
    for (let i = 0; i < stops.length; i++) {
      const a = stops[i];
      const aEnd = a.start_min + a.duration_min;
      for (let j = i + 1; j < stops.length; j++) {
        const b = stops[j];
        const reserved = Boolean(a.reserved || b.reserved);
        // The stop that should give way is named first: the one that is not locked.
        const [mover, keeper] = a.reserved && !b.reserved ? [b, a] : [a, b];
        const keeperName = keeper.reserved && keeper.kind !== "flight" ? `the reservation at ${keeper.name}` : keeper.name;
        if (b.start_min < aEnd) {
          const minutes = Math.min(aEnd, b.start_min + b.duration_min) - b.start_min;
          conflicts.push({
            dayIndex: day.index, ids: [a.id, b.id], kind: "overlap", minutes, reserved,
            text: `${mover.name} overlaps ${keeperName} (${clock12(keeper.start_min)} to ${clock12(keeper.start_min + keeper.duration_min)}).`,
          });
        } else if (j === i + 1 && aEnd + (b.travel_min || 0) > b.start_min) {
          const minutes = aEnd + (b.travel_min || 0) - b.start_min;
          conflicts.push({
            dayIndex: day.index, ids: [a.id, b.id], kind: "late", minutes, reserved,
            text: `Leaving ${a.name} at ${clock12(aEnd)} gets the group to ${b.name} ${minutes} min late for ${clock12(b.start_min)}.`,
          });
        }
      }
    }
  }
  return conflicts;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ---------- changes made by hand ----------
// Everything below works out what happens to a day when the organizer changes
// it. Each function returns { ok: true, days: [{ index, stops }] } to save,
// or { ok: false, reason } with the reason in words.
//
// The organizer has the final say, so a change by hand is only refused for a
// hard fact: the place is closed then, or the stop is a locked reservation.
// Meal times and the length of the day never refuse it.

// The times stops were pinned to on the calendar: { cardId: minute }.
function pinsOf(cards) {
  const pins = {};
  for (const card of cards) if (card.pinned_min != null) pins[card.id] = card.pinned_min;
  return pins;
}

// Where each stop starts now: { cardId: minute }.
function startsOf(cards) {
  const starts = {};
  for (const card of cards) starts[card.id] = card.start_min;
  return starts;
}

// A schedule, but only if every pinned stop in it starts exactly at its pin.
function keeps(schedule, pins) {
  const kept = schedule && schedule.stops.every((stop) => pins[stop.cardId] == null || stop.start === pins[stop.cardId]);
  return kept ? schedule : null;
}

// What is on a trip day, leaving one card out, in time order:
//   fixed  the stops that stay where they are
//   free   the stops that can be re-timed around them
function dayParts(cards, dayIndex, exceptId) {
  const stops = cards
    .filter((c) => c.status === "scheduled" && c.day_index === dayIndex && c.id !== exceptId && !overnight(c))
    .sort((a, b) => a.start_min - b.start_min);
  return { fixed: stops.filter(isFixed), free: stops.filter((c) => !isFixed(c)) };
}

// The stops exactly where they are now, with the travel between them worked
// out again. The last resort when a day cannot be re-timed neatly: nothing
// moves, and any clash is shown as a warning on the plan.
function asItIs(stops, legs) {
  const order = [...stops].sort((a, b) => a.start_min - b.start_min);
  return {
    stops: order.map((card, i) => ({
      cardId: card.id, start: card.start_min, end: card.start_min + card.duration_min,
      travel: i === 0 ? 0 : travelMinutes(order[i - 1], card, legs),
    })),
  };
}

// Times a day's free stops by the planner's rules. Pinned stops stay exactly
// at their times; the others take the order with the least travel.
// Returns null when no order does that.
function scheduleKeepingPins(free, trip, weekday, options) {
  if (free.length > 8) return null; // too many orders to try
  const pins = pinsOf(free);
  if (Object.keys(pins).length === 0) return scheduleDay(free, trip, weekday, {}, options);
  let best = null;
  for (const order of allOrders(free)) {
    const timed = keeps(timeOrder(order, trip, weekday, pins, options), pins);
    if (timed && (!best || timed.travel + timed.waiting * SETTINGS.waitCostShare < best.cost)) {
      best = { ...timed, cost: timed.travel + timed.waiting * SETTINGS.waitCostShare };
    }
  }
  return best;
}

// Times a day's free stops in the order they are in now. Each one keeps its
// time and only moves later when something is in its way.
// When a stop has nowhere left to go (it would have to move past its closing
// time), that stop stays where it is and the others are fitted around it. The
// plan then shows a warning on it, and the organizer decides what gives.
function scheduleHolding(free, trip, weekday, options, earliest = startsOf(free)) {
  const stuck = [];   // stops that could not move and were left in place
  let moving = free;
  for (let tries = 0; tries <= free.length; tries++) {
    const report = {};
    const timed = timeOrder(moving, trip, weekday, earliest, { ...options, fixed: [...(options.fixed || []), ...stuck], relaxed: true, report });
    if (timed) return timed;
    const card = report.card;
    // A stop that is not on the plan yet has no place to be left in.
    if (!card || card.status !== "scheduled" || card.start_min == null || card.day_index == null) return null;
    stuck.push(card);
    moving = moving.filter((c) => c.id !== card.id);
  }
  return null;
}

// Re-times a day after a stop left it. Returns the stops to save, or null to
// leave the day as it is.
function retimeDay(trip, cards, dayIndex, exceptId) {
  const { fixed, free } = dayParts(cards, dayIndex, exceptId);
  const weekday = dayDate(trip.start_date, dayIndex).getUTCDay();
  const options = { fixed, legs: trip.legs };
  const schedule = scheduleKeepingPins(free, trip, weekday, options) || scheduleHolding(free, trip, weekday, options);
  return schedule ? { index: dayIndex, stops: schedule.stops } : null;
}

// Puts a stop at an exact day, time and length, by hand. The stop lands
// there; the day's other stops keep their times and only move later when it
// is now in their way. Fixed points never move: if the stop is put on top of
// one, both stay and the plan shows a warning.
//
//   place  { dayIndex, startMin, durationMin? }   durationMin defaults to the card's own
//
// Returns { ok: true, days, start, minutes } (start = when it now begins),
// or { ok: false, reason }. Refused only when the place is closed.
// (A locked reservation is refused by the callers below, not here, so the
// details card can still change a reservation's time.)
export function placeCard(trip, cards, cardId, { dayIndex, startMin, durationMin }) {
  const card = cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: "That stop is no longer in the trip." };
  const weekday = dayDate(trip.start_date, dayIndex).getUTCDay();
  const hours = openWindow(card, weekday);
  if (!hours) return { ok: false, reason: `${card.name} is closed on ${WEEKDAYS[weekday]}s.` };

  const minutes = Math.max(5, Math.round(durationMin ?? card.duration_min));
  let start = Math.round(startMin);
  // When the opening hours are known, start at the time asked for or the
  // closest time the place is open. (A custom event has no hours: any time goes.)
  if (Array.isArray(card.hours)) {
    if (minutes > hours[1] - hours[0]) {
      return { ok: false, reason: `${card.name} is only open ${clock12(hours[0])} to ${clock12(hours[1])} on ${WEEKDAYS[weekday]}s. That is too short for this visit.` };
    }
    start = Math.min(Math.max(start, hours[0]), hours[1] - minutes);
  }
  // An idea is one visit on one day, so it ends by midnight. (Stays and flights may run on.)
  if ((card.kind || "idea") === "idea") start = Math.max(0, Math.min(start, 1440 - minutes));

  const fromDay = card.status === "scheduled" ? card.day_index : null;
  const moved = { ...card, status: "scheduled", day_index: dayIndex, start_min: start, duration_min: minutes };
  const { fixed, free } = dayParts(cards, dayIndex, cardId);
  // For this change the stop itself is a fixed point: it lands exactly where it was put.
  const options = { fixed: overnight(moved) ? fixed : [...fixed, moved], legs: trip.legs };
  const schedule = scheduleHolding(free, trip, weekday, options) || asItIs([...fixed, ...free, moved], trip.legs);

  const days = [{ index: dayIndex, stops: schedule.stops }];
  if (fromDay !== null && fromDay !== dayIndex) {
    const left = retimeDay(trip, cards, fromDay, cardId);
    if (left) days.push(left);
  }
  return { ok: true, days, toBank: false, start, minutes };
}

// Works out what happens when the organizer moves a card to another day
// without naming a time (the "Move" menu, or a drag in the list), or takes it
// out of the plan (toDay = null). Both days are re-timed.
//
// Returns { ok: true, days: [{ index, stops }], toBank, start } to save,
// or { ok: false, reason } when the move cannot work, in words for the organizer.
export function moveCard(trip, cards, cardId, toDay) {
  const card = cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: "That idea is no longer in the trip." };

  const fromDay = card.status === "scheduled" ? card.day_index : null;
  if (fromDay === toDay) return { ok: true, days: [], toBank: false };
  if (fromDay !== null && card.reserved) return { ok: false, reason: lockedReason(card) };

  // Taken out of the plan: the day it left closes up.
  if (toDay === null) {
    const left = retimeDay(trip, cards, fromDay, cardId);
    return { ok: true, days: left ? [left] : [], toBank: true };
  }

  // A custom event, stay, flight or duplicate keeps its own time on the new day.
  if (isFixed(card)) return placeCard(trip, cards, cardId, { dayIndex: toDay, startMin: card.start_min });

  const weekday = dayDate(trip.start_date, toDay).getUTCDay();
  if (!openWindow(card, weekday)) {
    return { ok: false, reason: `${card.name} is closed on ${WEEKDAYS[weekday]}s.` };
  }
  const { fixed, free } = dayParts(cards, toDay, cardId);
  const options = { fixed, legs: trip.legs };
  const arriving = { ...card, pinned_min: null, status: "arriving", start_min: null }; // free to land anywhere on the new day

  // First choice: the planner's own rules pick the best place in the day.
  let schedule = scheduleKeepingPins([...free, arriving], trip, weekday, options);
  // Otherwise (say the day already has two meals): the other stops keep their
  // times and this one takes the first gap it fits in. The organizer decides.
  for (let place = 0; !schedule && place <= free.length; place++) {
    const order = [...free.slice(0, place), arriving, ...free.slice(place)];
    schedule = scheduleHolding(order, trip, weekday, options, { ...startsOf(free), [card.id]: trip.day_start });
  }
  if (!schedule) {
    const hours = openWindow(card, weekday);
    return { ok: false, reason: `${card.name} is open ${clock12(hours[0])} to ${clock12(hours[1])} on ${WEEKDAYS[weekday]}s, and there is no room left in those hours.` };
  }

  const days = [{ index: toDay, stops: schedule.stops }];
  if (fromDay !== null) {
    const left = retimeDay(trip, cards, fromDay, cardId);
    if (left) days.push(left);
  }
  return { ok: true, days, toBank: false, start: schedule.stops.find((stop) => stop.cardId === cardId).start };
}

// Works out what happens when the organizer drags a stop to a time on the
// calendar: `toDay` and `atMinute` (minutes after midnight) are where it was
// dropped. The stop starts at that time (or the closest time the place is
// open) and the stops in its way move later.
//
// Returns { ok: true, days, start } to save (start = when the stop now begins),
// or { ok: false, reason }.
export function moveCardToTime(trip, cards, cardId, toDay, atMinute) {
  const card = cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: "That idea is no longer in the trip." };
  if (card.status === "scheduled" && card.reserved) return { ok: false, reason: lockedReason(card) };
  return placeCard(trip, cards, cardId, { dayIndex: toDay, startMin: atMinute });
}

// Makes a visit longer or shorter (the bottom edge of a calendar block was
// dragged). The stop keeps its start; the stops after it move later if needed.
export function resizeCard(trip, cards, cardId, durationMin) {
  const card = cards.find((c) => c.id === cardId);
  if (!card || card.status !== "scheduled") return { ok: false, reason: "That stop is no longer in the plan." };
  if (card.reserved) return { ok: false, reason: lockedReason(card) };
  const longest = (card.kind || "idea") === "idea" ? 8 * 60 : 24 * 60;
  const minutes = Math.min(Math.max(Math.round(durationMin / 15) * 15, 15), longest);
  const placed = placeCard(trip, cards, cardId, { dayIndex: card.day_index, startMin: card.start_min, durationMin: minutes });
  if (!placed.ok) return { ok: false, reason: `${card.name} cannot run that long: the place would close.` };
  return placed;
}

// Re-times a day after the travel mode between two of its stops changed
// (trip.legs already holds the new choice). The stops after that leg that are
// not locked move: later if the trip got slower, earlier if it got quicker
// and they were only waiting on the travel.
//
// Returns { ok: true, days, minutes } (minutes = the new travel time).
export function retimeAfterLeg(trip, cards, fromId, toId) {
  const to = cards.find((c) => c.id === toId);
  const from = cards.find((c) => c.id === fromId);
  if (!to || !from || to.status !== "scheduled") return { ok: false, reason: "Those stops are no longer next to each other." };
  const weekday = dayDate(trip.start_date, to.day_index).getUTCDay();
  const { fixed, free } = dayParts(cards, to.day_index, null);
  const all = [...fixed, ...free].sort((a, b) => a.start_min - b.start_min);
  const at = all.findIndex((c) => c.id === toId);
  if (at < 1 || all[at - 1].id !== fromId) return { ok: false, reason: "Those stops are no longer next to each other." };

  const minutes = travelMinutes(from, to, trip.legs);
  const saved = minutes - (to.travel_min || 0); // negative when the new way is quicker
  const earliest = startsOf(free);
  if (saved < 0) {
    // Quicker: the stops that were waiting only on travel start that much sooner.
    for (let i = at; i < all.length; i++) {
      const stop = all[i];
      const before = all[i - 1];
      const tight = stop.start_min === before.start_min + before.duration_min + (stop.travel_min || 0);
      if (isFixed(stop) || stop.pinned_min != null || !tight) break;
      earliest[stop.id] = stop.start_min + saved;
    }
  }
  const schedule = scheduleHolding(free, trip, weekday, { fixed, legs: trip.legs }, earliest) || asItIs(all, trip.legs);
  return { ok: true, minutes, days: [{ index: to.day_index, stops: schedule.stops }] };
}
