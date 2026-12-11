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
//   4. Food stops are meals: they start at lunch (11:30 to 2) or dinner (6 to 9),
//      one per meal, so a day holds at most two.
//      Nightlife starts at 6 PM or later.
//   5. A card that fits no day stays in the bank, with the reason.
//   6. Tidy up: swap two stops between days whenever that cuts travel.
//   7. Each day gets an ambition score from how much of it is spoken for.
//
// This file has no imports, so it can be read and tested by itself.

// ---------- settings you can tune ----------

export const SETTINGS = {
  maxStopsPerDay: 6,        // more than this stops being a holiday
  maxFoodStopsPerDay: 2,    // lunch and dinner; nobody wants three meals out in a row
  backToBackMealCost: 90,   // how much we dislike two food stops in a row, in "minutes of travel"
  joinRadiusKm: 3,          // an empty day counts as this far away, so nearby days are tried first
  spreadKmPerStop: 1,       // each stop a day already has counts like this much extra distance
  meals: [[690, 840], [1080, 1260]], // when a food stop may start: lunch 11:30 to 2, dinner 6 to 9
  nightStart: 1080,         // bars and karaoke start at 6 PM or later
  nightEnd: 1440,           // a bar, or a place that only opens in the evening, may run until midnight
  maxBusyShare: 0.85,       // a day may be at most this full (activities + travel)
  walkUnderKm: 1.2,         // shorter hops are walked
  walkMinutesPerKm: 15,     // walking pace, allowing for streets not being straight
  rideBaseMinutes: 10,      // getting to the platform, waiting, getting out
  rideMinutesPerKm: 3,      // city train or taxi
  waitCostShare: 0.25,      // how much we dislike waiting for a place to open, compared with travelling
};

// ---------- distance and travel time ----------

// Straight-line distance between two cards, in kilometres.
export function distanceKm(a, b) {
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// Estimated minutes to get from one card to the next, rounded up to 5.
export function travelMinutes(a, b) {
  const km = distanceKm(a, b);
  const minutes =
    km < SETTINGS.walkUnderKm
      ? km * SETTINGS.walkMinutesPerKm
      : SETTINGS.rideBaseMinutes + km * SETTINGS.rideMinutesPerKm;
  return Math.max(5, Math.ceil(minutes / 5) * 5);
}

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

// ---------- scheduling one day ----------

// Walks through the stops in the given order and works out the times.
// Returns null if the order does not work.
// `earliest` can hold a time a stop must not start before: { cardId: minute }.
function timeOrder(order, trip, weekday, earliest = {}) {
  let clock = trip.day_start;
  let travel = 0;
  let waiting = 0;
  let mealsInARow = 0;
  const mealsEaten = [];
  const stops = [];

  for (let i = 0; i < order.length; i++) {
    const card = order[i];
    const hours = openWindow(card, weekday);
    if (!hours) return null; // closed that day

    const hop = i === 0 ? 0 : travelMinutes(order[i - 1], card);
    const arrive = clock + hop;
    let start = Math.max(arrive, hours[0], earliest[card.id] || 0);
    if (card.category === "nightlife") start = Math.max(start, SETTINGS.nightStart);
    if (card.category === "food") {
      // A meal waits for lunch or dinner, and each of those is eaten once.
      let slot = nextMeal(start);
      if (slot && mealsEaten.includes(slot.meal)) slot = nextMeal(SETTINGS.meals[slot.meal][1] + 1);
      if (!slot) return null;
      start = slot.start;
      mealsEaten.push(slot.meal);
    }
    const end = start + card.duration_min;
    // The day ends at trip.day_end, except for a night out.
    const evening = card.category === "nightlife" || hours[0] >= SETTINGS.nightStart;
    const dayEnd = evening ? Math.max(trip.day_end, SETTINGS.nightEnd) : trip.day_end;
    if (end > Math.min(hours[1], dayEnd)) return null; // would close, or the day would run late

    waiting += start - arrive; // includes an idle morning before the first stop
    if (i > 0 && card.category === "food" && order[i - 1].category === "food") mealsInARow += 1;
    travel += hop;
    stops.push({ cardId: card.id, start, end, travel: hop });
    clock = end;
  }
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
export function scheduleDay(cards, trip, weekday, earliest = {}) {
  let best = null;
  for (const order of allOrders(cards)) {
    const timed = timeOrder(order, trip, weekday, earliest);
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

function busyMinutes(cards, schedule) {
  return cards.reduce((sum, card) => sum + card.duration_min, 0) + schedule.travel;
}

// ---------- the whole trip ----------

// The middle point of a day's stops.
function centre(cards) {
  return {
    lat: cards.reduce((sum, card) => sum + card.lat, 0) / cards.length,
    lng: cards.reduce((sum, card) => sum + card.lng, 0) / cards.length,
  };
}

// Builds the itinerary for a trip.
//
//   trip   the trip row (start_date, end_date, day_start, day_end)
//   cards  the trip's cards, each with `likes` (list of names)
//
// Returns:
//   days      one entry per trip day:
//             { index, stops: [{ cardId, start, end, travel }], travel, busy, ambition }
//   leftover  cards that stay in the bank: [{ cardId, reason }]
export function generateItinerary(trip, cards) {
  const dayCount = countDays(trip);
  const dayLength = trip.day_end - trip.day_start;
  const days = Array.from({ length: dayCount }, (_, index) => ({
    index,
    weekday: dayDate(trip.start_date, index).getUTCDay(),
    cards: [],
    schedule: { stops: [], travel: 0, waiting: 0 },
  }));
  const leftover = [];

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
      if (day.cards.length >= SETTINGS.maxStopsPerDay) continue;
      const foodStops = day.cards.filter((c) => c.category === "food").length;
      if (card.category === "food" && foodStops >= SETTINGS.maxFoodStopsPerDay) continue;

      const withCard = [...day.cards, card];
      const schedule = scheduleDay(withCard, trip, day.weekday);
      if (!schedule) continue;
      if (busyMinutes(withCard, schedule) > dayLength * SETTINGS.maxBusyShare) continue;

      const distance = day.cards.length === 0 ? SETTINGS.joinRadiusKm : distanceKm(card, centre(day.cards));
      const score = distance + day.cards.length * SETTINGS.spreadKmPerStop;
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
            const aSchedule = scheduleDay(aCards, trip, a.weekday);
            const bSchedule = aSchedule && scheduleDay(bCards, trip, b.weekday);
            if (!bSchedule) continue;
            if (aSchedule.travel + bSchedule.travel >= a.schedule.travel + b.schedule.travel) continue;
            const limit = dayLength * SETTINGS.maxBusyShare;
            if (busyMinutes(aCards, aSchedule) > limit || busyMinutes(bCards, bSchedule) > limit) continue;
            a.cards = aCards; a.schedule = aSchedule;
            b.cards = bCards; b.schedule = bSchedule;
            improved = true;
          }
        }
      }
    }
    if (!improved) break;
  }

  // Rule 7: score each day.
  return {
    days: days.map((day) => {
      const busy = busyMinutes(day.cards, day.schedule);
      return {
        index: day.index,
        stops: day.schedule.stops,
        travel: day.schedule.travel,
        busy,
        ambition: day.cards.length === 0 ? "free" : ambition(busy, trip),
      };
    }),
    leftover,
  };
}

// ---------- after the plan exists ----------

// Each trip day has a dot colour and a soft tint for its calendar blocks.
// Both come from the palette in DESIGN.md and repeat on longer trips.
export const DAY_COLORS = ["#D9822B", "#C2577A", "#2B3A6E", "#2E7D57", "#E4493B"];
export const DAY_TINTS = ["#FBEFD9", "#F7E1E8", "#E2E5F1", "#E3EBE5", "#FBE3E0"];

export function dayColor(dayIndex) {
  return DAY_COLORS[dayIndex % DAY_COLORS.length];
}

export function dayTint(dayIndex) {
  return DAY_TINTS[dayIndex % DAY_TINTS.length];
}

// Turns saved cards back into days: each day's stops in time order, with totals.
export function daysFromCards(trip, cards) {
  return Array.from({ length: countDays(trip) }, (_, index) => {
    const stops = cards
      .filter((card) => card.status === "scheduled" && card.day_index === index)
      .sort((a, b) => a.start_min - b.start_min);
    const travel = stops.reduce((sum, card) => sum + (card.travel_min || 0), 0);
    const busy = stops.reduce((sum, card) => sum + card.duration_min, 0) + travel;
    return {
      index,
      date: dayDate(trip.start_date, index),
      stops,
      travel,
      score: stops.length === 0 ? "free" : ambition(busy, trip),
    };
  });
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Works out what happens when the organizer moves a card to another day
// (or back to the bank, with toDay = null). Both days are re-timed.
//
// Returns { ok: true, days: [{ index, stops }], toBank } to save,
// or { ok: false, reason } when the move cannot work, in words for the organizer.
// The times stops were pinned to on the calendar: { cardId: minute }.
function pinsOf(cards) {
  const pins = {};
  for (const card of cards) if (card.pinned_min != null) pins[card.id] = card.pinned_min;
  return pins;
}

// A schedule, but only if every pinned stop in it starts exactly at its pin.
function keeps(schedule, pins) {
  const kept = schedule && schedule.stops.every((stop) => pins[stop.cardId] == null || stop.start === pins[stop.cardId]);
  return kept ? schedule : null;
}

// Times a day's stops. Pinned stops stay exactly at their times if any order
// allows it; if none does, the day is timed as if nothing were pinned.
function scheduleKeepingPins(cards, trip, weekday) {
  const pins = pinsOf(cards);
  if (Object.keys(pins).length > 0) {
    let best = null;
    for (const order of allOrders(cards)) {
      const timed = keeps(timeOrder(order, trip, weekday, pins), pins);
      if (timed && (!best || timed.travel + timed.waiting * SETTINGS.waitCostShare < best.cost)) {
        best = { ...timed, cost: timed.travel + timed.waiting * SETTINGS.waitCostShare };
      }
    }
    if (best) return best;
  }
  return scheduleDay(cards, trip, weekday);
}

export function moveCard(trip, cards, cardId, toDay) {
  const card = cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: "That idea is no longer in the trip." };

  const fromDay = card.status === "scheduled" ? card.day_index : null;
  if (fromDay === toDay) return { ok: true, days: [], toBank: false };
  const stopsOn = (dayIndex) =>
    cards.filter((c) => c.status === "scheduled" && c.day_index === dayIndex && c.id !== cardId);
  const weekdayOf = (dayIndex) => dayDate(trip.start_date, dayIndex).getUTCDay();
  const days = [];

  if (toDay !== null) {
    if (card.lat == null || card.lng == null) {
      return { ok: false, reason: `${card.name} has no confirmed location yet, so it cannot be timed.` };
    }
    const weekday = weekdayOf(toDay);
    const others = stopsOn(toDay);
    if (others.length >= 8) return { ok: false, reason: `${WEEKDAYS[weekday]} already has eight stops.` };
    if (!openWindow(card, weekday)) {
      return { ok: false, reason: `${card.name} is closed on ${WEEKDAYS[weekday]}s.` };
    }
    // The moved stop is free to land anywhere; the others keep their pinned times.
    const schedule = scheduleKeepingPins([...others, { ...card, pinned_min: null }], trip, weekday);
    if (!schedule) {
      return { ok: false, reason: `${card.name} does not fit on ${WEEKDAYS[weekday]} with its opening hours and the other stops.` };
    }
    days.push({ index: toDay, stops: schedule.stops });
  }

  if (fromDay !== null) {
    const rest = stopsOn(fromDay);
    const schedule = scheduleKeepingPins(rest, trip, weekdayOf(fromDay));
    if (schedule) days.push({ index: fromDay, stops: schedule.stops });
  }

  return { ok: true, days, toBank: toDay === null };
}

// Works out what happens when the organizer drags a stop to a time on the
// calendar: `toDay` and `atMinute` (minutes after midnight) are where it was
// dropped. The stop takes that place in the day's order and starts at that
// time if the rules allow it. If not, it keeps its place and the day is
// re-timed; failing that, the day is put in whatever order works.
//
// Returns { ok: true, days, start } to save (start = when the stop now begins),
// or { ok: false, reason }.
export function moveCardToTime(trip, cards, cardId, toDay, atMinute) {
  const card = cards.find((c) => c.id === cardId);
  if (!card) return { ok: false, reason: "That idea is no longer in the trip." };
  if (card.lat == null || card.lng == null) {
    return { ok: false, reason: `${card.name} has no confirmed location yet, so it cannot be timed.` };
  }

  const fromDay = card.status === "scheduled" ? card.day_index : null;
  const stopsOn = (dayIndex) =>
    cards
      .filter((c) => c.status === "scheduled" && c.day_index === dayIndex && c.id !== cardId)
      .sort((a, b) => a.start_min - b.start_min);
  const weekdayOf = (dayIndex) => dayDate(trip.start_date, dayIndex).getUTCDay();
  const weekday = weekdayOf(toDay);
  const others = stopsOn(toDay);

  if (others.length >= 8) return { ok: false, reason: `${WEEKDAYS[weekday]} already has eight stops.` };
  if (!openWindow(card, weekday)) return { ok: false, reason: `${card.name} is closed on ${WEEKDAYS[weekday]}s.` };

  // The stop goes in front of the first one whose middle is later than the drop.
  let place = others.findIndex((c) => c.start_min + c.duration_min / 2 > atMinute);
  if (place === -1) place = others.length;
  const order = [...others.slice(0, place), card, ...others.slice(place)];

  // First choice: this stop at the dropped time and the other pinned stops
  // where they were. Then without the other pins, then any time that works.
  const schedule =
    keeps(timeOrder(order, trip, weekday, { ...pinsOf(others), [card.id]: atMinute }), pinsOf(others)) ||
    timeOrder(order, trip, weekday, { [card.id]: atMinute }) ||
    timeOrder(order, trip, weekday) ||
    scheduleDay(order, trip, weekday);
  if (!schedule) {
    return { ok: false, reason: `${card.name} does not fit on ${WEEKDAYS[weekday]} with its opening hours and the other stops.` };
  }

  const days = [{ index: toDay, stops: schedule.stops }];
  if (fromDay !== null && fromDay !== toDay) {
    const left = scheduleKeepingPins(stopsOn(fromDay), trip, weekdayOf(fromDay));
    if (left) days.push({ index: fromDay, stops: left.stops });
  }
  return { ok: true, days, toBank: false, start: schedule.stops.find((stop) => stop.cardId === cardId).start };
}

// Makes a visit longer or shorter (the bottom edge of a calendar block was
// dragged). The day keeps its order; the stops after it shift.
export function resizeCard(trip, cards, cardId, durationMin) {
  const card = cards.find((c) => c.id === cardId);
  if (!card || card.status !== "scheduled") return { ok: false, reason: "That stop is no longer in the plan." };
  const minutes = Math.min(Math.max(Math.round(durationMin / 15) * 15, 15), 8 * 60);
  const weekday = dayDate(trip.start_date, card.day_index).getUTCDay();
  const order = cards
    .filter((c) => c.status === "scheduled" && c.day_index === card.day_index)
    .sort((a, b) => a.start_min - b.start_min)
    .map((c) => (c.id === cardId ? { ...c, duration_min: minutes } : c));
  // This stop keeps its start; pinned stops keep theirs when that still works.
  const schedule =
    keeps(timeOrder(order, trip, weekday, { ...pinsOf(order), [cardId]: card.start_min }), pinsOf(order.filter((c) => c.id !== cardId))) ||
    timeOrder(order, trip, weekday, { [cardId]: card.start_min }) ||
    timeOrder(order, trip, weekday);
  if (!schedule) {
    return { ok: false, reason: `${card.name} cannot run that long: the place would close, or the day would run too late.` };
  }
  return { ok: true, minutes, days: [{ index: card.day_index, stops: schedule.stops }] };
}
