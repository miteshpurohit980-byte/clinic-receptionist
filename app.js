/* Fenwick Dental — shared transport and the practice diary.
   One channel carries both directions: a patient's request goes up to reception,
   reception's answer comes back down. The page and the front desk read the same
   stream, so there is never a second copy of the diary to drift. */
(function (global) {
  "use strict";

  var CHANNEL = "fd-diary-xt8g04dp9jh9pd8ggfxp5g50930b";
  var TOPIC = "https://ntfy.envs.net/" + CHANNEL;

  function publish(event) {
    return fetch(TOPIC, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(event)
    }).then(function (r) {
      if (!r.ok) throw new Error("diary " + r.status);
      return true;
    });
  }

  function subscribe(onEvent) {
    var es = new EventSource(TOPIC + "/sse?since=all");
    es.onmessage = function (m) {
      var envelope, payload;
      try { envelope = JSON.parse(m.data); } catch (e) { return; }
      if (!envelope || !envelope.message) return;
      try { payload = JSON.parse(envelope.message); } catch (e) { return; }
      if (!payload || !payload.t) return;
      payload.at = payload.at || envelope.time * 1000;
      onEvent(payload);
    };
    return es;
  }

  /* Nothing a stranger types reaches the relay in full. The desk only has to
     prove that a request arrived, so the number travels as its last three. */
  function maskPhone(raw) {
    var d = String(raw == null ? "" : raw).replace(/\D/g, "");
    return d.length >= 3 ? "sample \u00b7\u00b7\u00b7" + d.slice(-3) : "sample";
  }

  /* ---- the diary itself ------------------------------------------------ */

  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

  /* Opening minutes from midnight. Sunday is closed. Saturday is a half day. */
  var HOURS = { 0: null, 1: [510, 1050], 2: [510, 1050], 3: [510, 1050], 4: [510, 1050], 5: [510, 1050], 6: [540, 780] };
  var LUNCH = [780, 840];          /* 13:00–14:00, Mon–Fri only */
  var CHAIRS = ["Chair 1", "Chair 2"];

  var TREATMENTS = {
    "check-up":  { label: "Check-up",        mins: 30, price: "£58", say: "A check-up" },
    "hygiene":   { label: "Hygiene visit",   mins: 45, price: "£72", say: "A hygiene visit" },
    "emergency": { label: "Something hurts", mins: 20, price: "£45", say: "A visit for something that hurts" }
  };

  function dayKey(d) {
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }

  function addDays(d, n) {
    var x = new Date(d.getTime());
    x.setDate(x.getDate() + n);
    x.setHours(0, 0, 0, 0);
    return x;
  }

  function dayLabel(d) {
    return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()];
  }

  function shortDay(d) {
    return DAYS[d.getDay()].slice(0, 3) + " " + d.getDate();
  }

  function clock(mins) {
    var h = Math.floor(mins / 60), m = mins % 60;
    var ap = h >= 12 ? "pm" : "am";
    h = h % 12 || 12;
    return h + ":" + (m < 10 ? "0" + m : m) + ap;
  }

  function overlaps(aStart, aMins, bStart, bMins) {
    return aStart < bStart + bMins && bStart < aStart + aMins;
  }

  /* A deterministic scatter of existing appointments, so the diary reads as a
     working book rather than an empty grid. Same seeds every load. */
  function seed(date, booked) {
    var k = dayKey(date), h = 0;
    for (var i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) % 9973;
    var hours = HOURS[date.getDay()];
    if (!hours) return;
    var taken = 0, wanted = 3 + (h % 4);
    for (var s = hours[0]; s + 30 <= hours[1] && taken < wanted; s += 30) {
      if (date.getDay() !== 6 && overlaps(s, 30, LUNCH[0], LUNCH[1] - LUNCH[0])) continue;
      h = (h * 37 + s) % 9973;
      if (h % 3 !== 0) continue;
      var chair = CHAIRS[(h >> 3) % CHAIRS.length];
      booked[dayKey(date) + "|" + chair + "|" + s] = { seeded: true, mins: 30, chair: chair, start: s };
      taken++;
    }
  }

  /* Free chairs for one treatment on one day. */
  function slotsFor(date, treatmentKey, booked) {
    var out = [];
    var hours = HOURS[date.getDay()];
    if (!hours) return out;
    var mins = TREATMENTS[treatmentKey].mins;
    var k = dayKey(date);
    for (var s = hours[0]; s + mins <= hours[1]; s += 30) {
      if (date.getDay() !== 6 && overlaps(s, mins, LUNCH[0], LUNCH[1] - LUNCH[0])) continue;
      var free = CHAIRS.filter(function (chair) {
        for (var key in booked) {
          if (key.indexOf(k + "|" + chair + "|") !== 0) continue;
          var b = booked[key];
          if (overlaps(s, mins, b.start, b.mins)) return false;
        }
        return true;
      });
      if (free.length) out.push({ start: s, chair: free[0], chairsFree: free.length });
    }
    return out;
  }

  /* The next few days the practice is actually open. */
  function openDays(from, count) {
    var out = [], d = addDays(from, 0), guard = 0;
    while (out.length < count && guard++ < 21) {
      if (HOURS[d.getDay()]) out.push(new Date(d.getTime()));
      d = addDays(d, 1);
    }
    return out;
  }

  global.FD = {
    publish: publish, subscribe: subscribe, maskPhone: maskPhone, CHANNEL: CHANNEL,
    DAYS: DAYS, MONTHS: MONTHS, HOURS: HOURS, CHAIRS: CHAIRS, TREATMENTS: TREATMENTS,
    dayKey: dayKey, addDays: addDays, dayLabel: dayLabel, shortDay: shortDay, clock: clock,
    seed: seed, slotsFor: slotsFor, openDays: openDays
  };
})(window);
