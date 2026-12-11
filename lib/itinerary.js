// Builds the day-by-day itinerary. No AI here: just rules, so the same votes
// always give the same plan and every choice can be explained.
//
// The rules, in order:
//   1. Rank cards by likes. Cards nobody liked stay in the bank.
//   2. Take cards from the top of the ranking, one at a time. Put each one in
//      the day whose other stops are closest to it (so a day stays in one part
//      of town), as long as the day still works with it added.
//   3. A day "works" if there is an order of its stops where every stop is
//      open when you get there and the day ends on time. Among the orders
//      that work, we keep the one with the least travel.
//   4. A day holds at most two food stops, and they are kept apart if possible.
//   5. A card that fits no day stays in the bank, with the reason.
//   6. Each day gets an ambition score from how much of it is spoken for.
//
// This file has no imports, so it can be read and tested by itself.

// ---------- settings you can tune ----------

export const SETTINGS = {
  maxStopsPerDay: 6,        // more than this stops being a holiday
  maxFoodStopsPerDay: 2,    // lunch and dinner; nobody wants three meals out in a row
  backToBackMealCost: 90,   // how much we dislike two food stops in a row, in "minutes of travel"
  joinRadiusKm: 3,          // a card joins a day if it is this close to the day's other stops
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

// ---------- scheduling one day ----------

// Walks through the stops in the given order and works out the times.
// Returns null if the order does not work.
function timeOrder(order, trip, weekday) {
  let clock = trip.day_start;
  let travel = 0;
  let waiting = 0;
  let mealsInARow = 0;
  const stops = [];

  for (let i = 0; i < order.length; i++) {
    const card = order[i];
    const hours = openWindow(card, weekday);
    if (!hours) return null; // closed that day

    const hop = i === 0 ? 0 : travelMinutes(order[i - 1], card);
    const arrive = clock + hop;
    const start = Math.max(arrive, hours[0]);
    const end = start + card.duration_min;
    if (end > Math.min(hours[1], trip.day_end)) return null; // would close, or the day would run late

    if (i > 0) waiting += start - arrive;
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
export function scheduleDay(cards, trip, weekday) {
  let best = null;
  for (const order of allOrders(cards)) {
    const timed = timeOrder(order, trip, weekday);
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

    // Rule 2: which days to try first. Days with stops nearby come first, then
    // empty days, then days in another part of town.
    const preference = days
      .map((day) => ({
        day,
        distance: day.cards.length === 0 ? SETTINGS.joinRadiusKm : distanceKm(card, centre(day.cards)),
      }))
      .sort((a, b) => a.distance - b.distance || a.day.index - b.day.index);

    // Rule 3: take the first day that still works with this card added.
    let placed = false;
    let openSomeDay = false;
    for (const { day } of preference) {
      if (openWindow(card, day.weekday)) openSomeDay = true;
      if (day.cards.length >= SETTINGS.maxStopsPerDay) continue;
      const foodStops = day.cards.filter((c) => c.category === "food").length;
      if (card.category === "food" && foodStops >= SETTINGS.maxFoodStopsPerDay) continue;

      const withCard = [...day.cards, card];
      const schedule = scheduleDay(withCard, trip, day.weekday);
      if (!schedule) continue;
      if (busyMinutes(withCard, schedule) > dayLength * SETTINGS.maxBusyShare) continue;

      day.cards = withCard;
      day.schedule = schedule;
      placed = true;
      break;
    }

    // Rule 5: nothing fits, so it stays in the bank.
    if (!placed) {
      leftover.push({ cardId: card.id, reason: openSomeDay ? "Days are full" : "Closed on every day of the trip" });
    }
  }

  // Rule 6: score each day.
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

// One colour per trip day, used for the day's label and its pins on the map.
export const DAY_COLORS = ["#E4572E", "#2E6FE4", "#17A673", "#8E44D9", "#D98E04", "#D6357A", "#0E94AD", "#6B7A12"];

export function dayColor(dayIndex) {
  return DAY_COLORS[dayIndex % DAY_COLORS.length];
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
    const schedule = scheduleDay([...others, card], trip, weekday);
    if (!schedule) {
      return { ok: false, reason: `${card.name} does not fit on ${WEEKDAYS[weekday]} with its opening hours and the other stops.` };
    }
    days.push({ index: toDay, stops: schedule.stops });
  }

  if (fromDay !== null) {
    const rest = stopsOn(fromDay);
    const schedule = scheduleDay(rest, trip, weekdayOf(fromDay));
    if (schedule) days.push({ index: fromDay, stops: schedule.stops });
  }

  return { ok: true, days, toBank: toDay === null };
}
