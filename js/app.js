// LoyaltyFlow — loyalty, referral & repeat-revenue economics for small businesses.
// Pure vanilla JS. No network calls; state lives in localStorage only.
(function () {
  "use strict";
  var DATA = window.LOYALTY_DATA;
  var LS_KEY = "loyaltyflow-v1";

  var INPUT_KEYS = [
    "baseCustomers", "ticket", "margin", "visitsPerYear", "cac",
    "enrolRate", "repeatLift", "ticketLift", "pointsPerDollar", "pointValueCents",
    "redemptionRate", "referralRate", "referralReward", "signupBonus", "monthlyCost",
    "silverAt", "goldAt"
  ];

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v, fallback) { var n = parseFloat(v); return isFinite(n) ? n : (fallback || 0); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function money(v) {
    var sign = v < 0 ? "-$" : "$";
    return sign + Math.abs(Math.round(v)).toLocaleString("en-US");
  }
  function money2(v) { return "$" + v.toFixed(2); }
  function fmt(v, digits) {
    return Number(v).toLocaleString("en-US", {
      minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0
    });
  }
  function pct(v, digits) { return fmt(v, digits == null ? 0 : digits) + "%"; }

  function presetById(id) {
    for (var i = 0; i < DATA.presets.length; i++) if (DATA.presets[i].id === id) return DATA.presets[i];
    return DATA.presets[0];
  }

  // Deterministic seeded members scaled to the active preset, so the member
  // table always looks like it belongs to the business on screen.
  function seedMembers(preset) {
    var inp = preset.inputs;
    var interval = 365 / Math.max(inp.visitsPerYear, 0.5);
    var lastFactors = [0.2, 0.6, 1.0, 1.9, 3.4, 0.4];
    return DATA.memberNames.map(function (name, i) {
      var visitFactor = 0.4 + ((i * 37) % 100) / 100 * 1.7;
      var visits = Math.max(1, Math.round(inp.visitsPerYear * visitFactor));
      var spend = Math.round(visits * inp.ticket * (0.9 + ((i * 53) % 70) / 100));
      var points = Math.round(spend * inp.pointsPerDollar * (0.25 + ((i * 29) % 70) / 100));
      return {
        id: "m" + (i + 1),
        name: name,
        visits: visits,
        spend: spend,
        points: points,
        lastDays: Math.round(interval * lastFactors[i % lastFactors.length]),
        referrals: i % 5 === 0 ? 2 : (i % 3 === 0 ? 1 : 0)
      };
    });
  }

  function defaultState() {
    var p = DATA.presets[0];
    return {
      presetId: p.id,
      inputs: JSON.parse(JSON.stringify(p.inputs)),
      members: seedMembers(p),
      segment: "atrisk",
      channel: "whatsapp",
      target: 25000
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return defaultState();
      var s = JSON.parse(raw);
      if (!s || !s.inputs || !Array.isArray(s.members)) return defaultState();
      var d = defaultState();
      INPUT_KEYS.forEach(function (k) { if (!isFinite(parseFloat(s.inputs[k]))) s.inputs[k] = d.inputs[k]; });
      if (!s.segment) s.segment = "atrisk";
      if (!s.channel) s.channel = "whatsapp";
      if (!isFinite(parseFloat(s.target))) s.target = 25000;
      return s;
    } catch (e) { return defaultState(); }
  }

  var state = loadState();
  var memberSeq = 1000;

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
  }

  function toast(msg) {
    var t = el("toast");
    t.textContent = msg;
    window.clearTimeout(toast._timer);
    toast._timer = window.setTimeout(function () { t.textContent = ""; }, 3600);
  }

  // ---------- Core economics ----------
  // Tier mix estimated with an exponential spend distribution around the
  // average member's yearly spend: P(spend > t) = exp(-t / average).
  function tierShares(avgSpend, silverAt, goldAt) {
    if (avgSpend <= 0) return { bronze: 1, silver: 0, gold: 0, weightedMultiplier: 1 };
    var silver = Math.max(0, silverAt);
    var gold = Math.max(silver, goldAt);
    var pSilverPlus = Math.exp(-silver / avgSpend);
    var pGold = Math.exp(-gold / avgSpend);
    var shares = {
      bronze: clamp(1 - pSilverPlus, 0, 1),
      silver: clamp(pSilverPlus - pGold, 0, 1),
      gold: clamp(pGold, 0, 1)
    };
    shares.weightedMultiplier =
      shares.bronze * DATA.tiers[0].multiplier +
      shares.silver * DATA.tiers[1].multiplier +
      shares.gold * DATA.tiers[2].multiplier;
    return shares;
  }

  function calc(inp, factor) {
    factor = factor || { enrol: 1, lift: 1, referral: 1 };
    var enrolRate = clamp(inp.enrolRate * factor.enrol, 0, 100);
    var repeatLift = inp.repeatLift * factor.lift;
    var ticketLift = inp.ticketLift * factor.lift;
    var referralRate = inp.referralRate * factor.referral;

    var members = inp.baseCustomers * enrolRate / 100;
    var baselineVisits = members * inp.visitsPerYear;
    var memberVisits = baselineVisits * (1 + repeatLift / 100);
    var memberTicket = inp.ticket * (1 + ticketLift / 100);
    var baselineRevenue = baselineVisits * inp.ticket;
    var memberRevenue = memberVisits * memberTicket;
    var incrementalRevenue = memberRevenue - baselineRevenue;
    var incrementalGross = incrementalRevenue * inp.margin / 100;

    var avgMemberSpend = members > 0 ? memberRevenue / members : 0;
    var shares = tierShares(avgMemberSpend, inp.silverAt, inp.goldAt);
    var baseEarnRate = inp.pointsPerDollar * inp.pointValueCents / 100; // fraction of spend
    var effectiveEarnRate = baseEarnRate * shares.weightedMultiplier;
    var pointsEarned = memberRevenue * inp.pointsPerDollar * shares.weightedMultiplier;
    var rewardEarnedValue = memberRevenue * effectiveEarnRate;
    var rewardCost = rewardEarnedValue * clamp(inp.redemptionRate, 0, 100) / 100;
    var breakageValue = rewardEarnedValue - rewardCost;

    var referrals = members * referralRate / 100;
    // Referred customers join through the year, so count half a year of their
    // normal visit rhythm in year one — deliberately conservative.
    var referralGross = referrals * inp.ticket * inp.visitsPerYear * 0.5 * inp.margin / 100;
    var referralRewardCost = referrals * inp.referralReward;
    var cacSaved = referrals * inp.cac;

    var programCost = inp.monthlyCost * 12;
    var totalCosts = rewardCost + referralRewardCost + programCost;
    var net = incrementalGross + referralGross - totalCosts;
    var roi = totalCosts > 0 ? net / totalCosts : 0;

    var ltvBase = inp.ticket * inp.visitsPerYear * inp.margin / 100;
    var ltvMember = members > 0
      ? (memberRevenue / members) * inp.margin / 100 - rewardCost / members
      : 0;

    return {
      members: members, baselineVisits: baselineVisits, memberVisits: memberVisits,
      extraVisits: memberVisits - baselineVisits, memberTicket: memberTicket,
      baselineRevenue: baselineRevenue, memberRevenue: memberRevenue,
      incrementalRevenue: incrementalRevenue, incrementalGross: incrementalGross,
      avgMemberSpend: avgMemberSpend, shares: shares,
      baseEarnRate: baseEarnRate, effectiveEarnRate: effectiveEarnRate,
      pointsEarned: pointsEarned, rewardEarnedValue: rewardEarnedValue,
      rewardCost: rewardCost, breakageValue: breakageValue,
      referrals: referrals, referralGross: referralGross,
      referralRewardCost: referralRewardCost, cacSaved: cacSaved,
      programCost: programCost, totalCosts: totalCosts, net: net, roi: roi,
      ltvBase: ltvBase, ltvMember: ltvMember,
      signupCostYear1: members * inp.signupBonus,
      netPerMember: members > 0 ? net / members : 0
    };
  }

  function healthScore(inp, r) {
    var profitability = clamp(r.roi / 1.5, 0, 1) * 40;             // 1.5x return on programme cost = full marks
    var enrolment = clamp(inp.enrolRate / 60, 0, 1) * 20;           // 60% of base joined = full marks
    var lift = clamp((inp.repeatLift + inp.ticketLift) / 35, 0, 1) * 20;
    var referral = clamp(inp.referralRate / 12, 0, 1) * 20;         // 12% of members referring = full marks
    return {
      total: Math.round(profitability + enrolment + lift + referral),
      profitability: profitability, enrolment: enrolment, lift: lift, referral: referral
    };
  }

  // Launch year: enrolment ramps from 25% of target to 100% by month 6;
  // sign-up bonuses are paid for members as they join.
  function projection(inp, r) {
    var months = [];
    var cumulative = 0;
    var prevRamp = 0.25;
    for (var m = 1; m <= 12; m++) {
      var ramp = Math.min(1, 0.25 + 0.125 * m);
      var joining = r.members * Math.max(0, ramp - prevRamp);
      var monthlyNet = (r.net / 12) * ramp - joining * inp.signupBonus;
      cumulative += monthlyNet;
      months.push({ month: m, ramp: ramp, monthlyNet: monthlyNet, cumulative: cumulative });
      prevRamp = ramp;
    }
    var breakEvenMonth = null;
    for (var i = 0; i < months.length; i++) {
      if (months[i].cumulative >= 0) { breakEvenMonth = months[i].month; break; }
    }
    return { months: months, year1Net: cumulative, breakEvenMonth: breakEvenMonth };
  }

  // ---------- Members ----------
  function memberTier(member) {
    if (member.spend >= Math.max(state.inputs.silverAt, state.inputs.goldAt)) return "gold";
    if (member.spend >= state.inputs.silverAt) return "silver";
    return "bronze";
  }
  function memberStatus(member) {
    var interval = 365 / Math.max(state.inputs.visitsPerYear, 0.5);
    if (member.lastDays > interval * 2.5) return "lapsed";
    if (member.lastDays > interval * 1.5) return "atrisk";
    if (memberTier(member) === "gold") return "vip";
    return "active";
  }
  var STATUS_LABELS = { vip: "VIP", active: "Active", atrisk: "At risk", lapsed: "Lapsed" };
  var TIER_LABELS = { bronze: "Bronze", silver: "Silver", gold: "Gold" };

  function segmentMembers(segmentId) {
    return state.members.filter(function (m) { return memberStatus(m) === segmentId; });
  }

  // ---------- Rendering ----------
  function renderPresets() {
    el("presetRow").innerHTML = DATA.presets.map(function (p) {
      return '<button type="button" class="preset' + (p.id === state.presetId ? " active" : "") +
        '" data-preset="' + p.id + '"><strong>' + esc(p.name) + "</strong><small>" +
        esc(p.niche) + " · " + esc(p.city) + "</small></button>";
    }).join("");
    var p = presetById(state.presetId);
    el("businessLine").textContent = p.name + " — " + p.niche + ", " + p.city +
      " (fictional demo business; edit any number to model your own).";
  }

  function syncInputs() {
    INPUT_KEYS.forEach(function (k) {
      var input = el("in" + k.charAt(0).toUpperCase() + k.slice(1));
      if (input && document.activeElement !== input) input.value = state.inputs[k];
    });
    var range = el("inEnrolRateRange");
    if (document.activeElement !== range) range.value = clamp(state.inputs.enrolRate, 5, 90);
    var target = el("inTarget");
    if (document.activeElement !== target) target.value = state.target;
  }

  function kpi(label, value, cls) {
    return '<div class="kpi ' + (cls || "") + '"><div class="v">' + value +
      '</div><div class="k">' + label + "</div></div>";
  }

  function renderForecast(inp, r, health) {
    el("healthScore").textContent = health.total;
    el("healthVerdict").textContent =
      health.total >= 75 ? "Strong programme" :
      health.total >= 55 ? "Healthy — tune the weak spots" :
      health.total >= 35 ? "Fragile — fix before launching" : "Rework the design";
    el("scoreExplain").textContent =
      "Score = profitability " + Math.round(health.profitability) + "/40 + enrolment " +
      Math.round(health.enrolment) + "/20 + member lift " + Math.round(health.lift) +
      "/20 + referrals " + Math.round(health.referral) +
      "/20. Full marks need a 3× return on programme cost, 60% of customers joined, " +
      "35 points of combined visit + basket lift, and 12% of members referring yearly.";

    var ltvUplift = r.ltvBase > 0 ? (r.ltvMember / r.ltvBase - 1) * 100 : 0;
    el("kpiGrid").innerHTML =
      kpi("Members joined", fmt(r.members)) +
      kpi("Extra visits / year", fmt(r.extraVisits)) +
      kpi("Extra revenue / year", money(r.incrementalRevenue)) +
      kpi("Referral customers / year", fmt(r.referrals)) +
      kpi("Net profit / year", money(r.net), r.net >= 0 ? "good" : "bad") +
      kpi("Return on programme cost", fmt(r.roi, 1) + "×", r.roi >= 1 ? "good" : (r.roi >= 0 ? "warn" : "bad")) +
      kpi("Member value vs non-member", (ltvUplift >= 0 ? "+" : "") + pct(ltvUplift), ltvUplift >= 0 ? "good" : "bad") +
      kpi("Acquisition cost avoided", money(r.cacSaved));

    var rows = [
      { stage: "Extra gross profit from member lift", value: r.incrementalGross, cost: false },
      { stage: "Gross profit from referred customers (year 1)", value: r.referralGross, cost: false },
      { stage: "Rewards redeemed by members", value: -r.rewardCost, cost: true },
      { stage: "Referral rewards paid", value: -r.referralRewardCost, cost: true },
      { stage: "Programme running cost", value: -r.programCost, cost: true },
      { stage: "Net programme profit", value: r.net, cost: r.net < 0 }
    ];
    var max = Math.max.apply(null, rows.map(function (row) { return Math.abs(row.value); }).concat([1]));
    el("flowList").innerHTML = rows.map(function (row) {
      var width = Math.max(1.5, Math.abs(row.value) / max * 100);
      return '<div class="flow-row"><div class="stage">' + esc(row.stage) +
        '</div><div class="bar-wrap"><div class="bar' + (row.cost ? " cost" : "") +
        '" style="width:' + width.toFixed(1) + '%"></div></div><div class="n">' +
        money(row.value) + "</div></div>";
    }).join("");

    el("liabilityLine").textContent =
      "Points check: members earn about " + fmt(r.pointsEarned) + " points a year worth " +
      money(r.rewardEarnedValue) + " (" + pct(r.effectiveEarnRate * 100, 2) +
      " of member spend after tier multipliers). At " + pct(inp.redemptionRate) +
      " redemption, " + money(r.rewardCost) + " is actually claimed and " + money(r.breakageValue) +
      " expires unused (breakage). Keep the unredeemed balance on your books as a liability — " +
      "never spend it twice. A member is worth " + money(r.ltvMember) + " a year in gross profit " +
      "after reward costs, against " + money(r.ltvBase) + " for a non-member.";
  }

  function renderScenarios(inp) {
    var scenarios = [
      { name: "Conservative", factor: { enrol: 0.7, lift: 0.6, referral: 0.6 } },
      { name: "Expected", factor: { enrol: 1, lift: 1, referral: 1 } },
      { name: "Optimistic", factor: { enrol: 1.25, lift: 1.3, referral: 1.4 } }
    ];
    var html = "<thead><tr><th>Scenario</th><th>Members</th><th>Extra visits</th>" +
      "<th>Extra revenue</th><th>Referrals</th><th>Programme costs</th><th>Net / year</th></tr></thead><tbody>";
    scenarios.forEach(function (s) {
      var r = calc(inp, s.factor);
      html += "<tr><td><strong>" + s.name + "</strong></td><td>" + fmt(r.members) + "</td><td>" +
        fmt(r.extraVisits) + "</td><td>" + money(r.incrementalRevenue) + "</td><td>" +
        fmt(r.referrals) + "</td><td>" + money(r.totalCosts) + "</td><td><strong>" +
        money(r.net) + "</strong></td></tr>";
    });
    el("scenarioTable").innerHTML = html + "</tbody>";
  }

  function drawProjection(proj) {
    var canvas = el("projectionChart");
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    var W = canvas.width, H = canvas.height;
    var padL = 64, padR = 16, padT = 18, padB = 34;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var values = [];
    proj.months.forEach(function (m) { values.push(m.monthlyNet, m.cumulative); });
    var maxV = Math.max.apply(null, values.concat([0]));
    var minV = Math.min.apply(null, values.concat([0]));
    if (maxV === minV) maxV = minV + 1;
    function y(v) { return padT + (maxV - v) / (maxV - minV) * plotH; }
    ctx.clearRect(0, 0, W, H);
    ctx.font = "12px system-ui, sans-serif";
    // Zero line + extremes
    ctx.strokeStyle = "#c9a9bc"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y(0)); ctx.lineTo(W - padR, y(0)); ctx.stroke();
    ctx.fillStyle = "#6d5a68"; ctx.textAlign = "right";
    ctx.fillText(money(maxV), padL - 8, y(maxV) + 4);
    ctx.fillText(money(minV), padL - 8, y(minV) + 4);
    ctx.fillText("$0", padL - 8, y(0) + 4);
    // Monthly bars
    var slot = plotW / 12;
    proj.months.forEach(function (m, i) {
      var x = padL + i * slot + slot * 0.18;
      var w = slot * 0.64;
      var top = y(Math.max(0, m.monthlyNet));
      var height = Math.abs(y(m.monthlyNet) - y(0));
      ctx.fillStyle = m.monthlyNet >= 0 ? "#8a2a5b" : "#b91c1c";
      ctx.fillRect(x, top, w, Math.max(1, height));
      ctx.fillStyle = "#6d5a68"; ctx.textAlign = "center";
      ctx.fillText("M" + m.month, x + w / 2, H - 12);
    });
    // Cumulative line
    ctx.strokeStyle = "#e8a33d"; ctx.lineWidth = 3; ctx.beginPath();
    proj.months.forEach(function (m, i) {
      var x = padL + i * slot + slot / 2;
      if (i === 0) ctx.moveTo(x, y(m.cumulative)); else ctx.lineTo(x, y(m.cumulative));
    });
    ctx.stroke();
    ctx.fillStyle = "#8a5a00";
    proj.months.forEach(function (m, i) {
      var x = padL + i * slot + slot / 2;
      ctx.beginPath(); ctx.arc(x, y(m.cumulative), 3.5, 0, Math.PI * 2); ctx.fill();
    });
  }

  function renderProjection(inp, r) {
    var proj = projection(inp, r);
    drawProjection(proj);
    el("projectionLine").textContent =
      "Launch year: " + money(proj.year1Net) + " net after " + money(r.signupCostYear1) +
      " of sign-up bonuses paid as members join. " +
      (proj.breakEvenMonth
        ? "The programme is cumulatively in profit from month " + proj.breakEvenMonth + "."
        : "The programme does not break even within the first 12 months on these numbers — " +
          "raise the lift, trim the reward value, or lower the running cost before launching.") +
      " From year two, the steady-state figure is " + money(r.net) + " a year.";
    return proj;
  }

  function renderTiers(inp, r) {
    var shares = r.shares;
    el("tierCards").innerHTML = DATA.tiers.map(function (tier) {
      var share = shares[tier.id];
      var threshold = tier.id === "bronze" ? "Everyone who joins" :
        "From " + money(tier.id === "silver" ? inp.silverAt : Math.max(inp.silverAt, inp.goldAt)) + " / year";
      return '<div class="tier-card"><h4><span class="badge ' + tier.id + '">' + tier.name +
        '</span></h4><div class="big">' + fmt(r.members * share) + " members</div>" +
        "<p>" + pct(share * 100) + " of members · " + threshold + "</p>" +
        '<div class="tier-bar"><div style="width:' + (share * 100).toFixed(1) + '%"></div></div>' +
        "<p>" + esc(tier.perk) + "</p></div>";
    }).join("");

    var pointsPerVisit = r.memberTicket * inp.pointsPerDollar;
    var rewardPoints = inp.pointValueCents > 0 ? 1000 : 0;
    var rewardValue = rewardPoints * inp.pointValueCents / 100;
    var visitsToReward = pointsPerVisit > 0 ? rewardPoints / pointsPerVisit : Infinity;
    var monthsToReward = isFinite(visitsToReward)
      ? visitsToReward / Math.max(inp.visitsPerYear * (1 + inp.repeatLift / 100), 0.1) * 12
      : Infinity;
    el("journeyLine").textContent =
      "Member journey: an average member visit of " + money2(r.memberTicket) + " earns about " +
      fmt(pointsPerVisit) + " points (Bronze rate). A " + money2(rewardValue) +
      " reward (1,000 points) takes roughly " +
      (isFinite(visitsToReward) ? fmt(visitsToReward, 1) + " visits — about " + fmt(monthsToReward, 1) + " months" : "forever at this earn rate") +
      ". Rewards that arrive within 2–4 months feel real; much slower and members stop caring. " +
      "Tier multipliers lift the true earn rate from " + pct(r.baseEarnRate * 100, 2) + " to " +
      pct(r.effectiveEarnRate * 100, 2) + " of spend, which is already priced in above.";
  }

  function buildMessage(inp) {
    var p = presetById(state.presetId);
    var segment = state.segment;
    var channel = state.channel;
    var halfReward = money(inp.referralReward / 2);
    var subject = "";
    var body = "";
    if (segment === "atrisk") {
      subject = "We miss you at " + p.name + " — your points are waiting";
      body = "Hi [Name], it's been a little while since your last visit to " + p.name +
        " and your loyalty points are still sitting in your account. Come back this month and " +
        "we'll double the points on your visit — no catch, just a thank-you for being a regular. " +
        "Reply to this message to book your usual slot.";
    } else if (segment === "lapsed") {
      subject = "A welcome-back gift from " + p.name;
      body = "Hi [Name], we would love to see you again at " + p.name + ". As a welcome-back gift, " +
        "we have added a " + money(inp.signupBonus) + " credit to your loyalty account — it is yours " +
        "to use on your next visit, and your old points are still there too. Reply to book, " +
        "or just walk in and mention this message.";
    } else {
      subject = "Thank you — a Gold member treat from " + p.name;
      body = "Hi [Name], you are one of our best customers and we notice. As a Gold member you get " +
        "first pick of new slots and offers before anyone else. And if a friend would love " +
        p.name + " too, send them our way: you both receive " + halfReward +
        " in loyalty credit when they visit. Thank you for being part of our story.";
    }
    if (channel === "email") return "Subject: " + subject + "\n\n" + body + "\n\n— The team at " + p.name + ", " + p.city;
    if (channel === "sms") {
      return p.name + ": " + body.replace("Reply to this message to book your usual slot.", "Reply BOOK to reserve.")
        .replace("Reply to book, or just walk in and mention this message.", "Reply BOOK or walk in.");
    }
    return body + "\n\n— " + p.name + " 💜";
  }

  function renderWinback(inp, r) {
    el("segmentCards").innerHTML = DATA.segments.map(function (seg) {
      var members = segmentMembers(seg.id);
      var expectedReturns = members.length * seg.successRate;
      // A returned member is worth roughly a year of member gross profit.
      var expectedValue = expectedReturns * Math.max(r.ltvMember, 0);
      return '<div class="tier-card"><h4><span class="badge ' + seg.id + '">' + seg.name +
        '</span></h4><div class="big">' + members.length + " members</div>" +
        "<p>" + esc(seg.blurb) + "</p>" +
        "<p>At a " + pct(seg.successRate * 100) + " response rate: ~" + fmt(expectedReturns, 1) +
        " returns worth about " + money(expectedValue) + " in yearly gross profit " +
        "(scaled to this demo list).</p></div>";
    }).join("");
    var select = el("segmentSelect");
    if (!select.options.length) {
      select.innerHTML = DATA.segments.map(function (seg) {
        return '<option value="' + seg.id + '">' + seg.name + "</option>";
      }).join("");
    }
    select.value = state.segment;
    el("channelSelect").value = state.channel;
    el("messageBox").textContent = buildMessage(inp);
  }

  function renderMembers(inp) {
    var totalPoints = state.members.reduce(function (s, m) { return s + m.points; }, 0);
    var pointsValue = totalPoints * inp.pointValueCents / 100;
    var atRisk = segmentMembers("atrisk").length;
    var lapsed = segmentMembers("lapsed").length;
    el("memberTotals").innerHTML =
      kpi("Members on list", fmt(state.members.length)) +
      kpi("Points outstanding", fmt(totalPoints)) +
      kpi("Points liability", money(pointsValue), "warn") +
      kpi("At risk + lapsed", fmt(atRisk + lapsed), atRisk + lapsed > 0 ? "warn" : "good");

    var query = (el("memberSearch").value || "").toLowerCase();
    var tierFilter = el("tierFilter").value;
    var statusFilter = el("statusFilter").value;
    var rows = state.members.filter(function (m) {
      if (query && m.name.toLowerCase().indexOf(query) === -1) return false;
      if (tierFilter !== "all" && memberTier(m) !== tierFilter) return false;
      if (statusFilter !== "all" && memberStatus(m) !== statusFilter) return false;
      return true;
    }).sort(function (a, b) { return b.spend - a.spend; });

    var html = "<thead><tr><th>Member</th><th>Tier</th><th>Status</th><th>Visits / yr</th>" +
      "<th>Spend / yr</th><th>Points</th><th>Last visit</th><th>Referrals</th><th>Actions</th></tr></thead><tbody>";
    if (!rows.length) {
      html += '<tr><td colspan="9">No members match those filters.</td></tr>';
    }
    rows.forEach(function (m) {
      var tier = memberTier(m);
      var status = memberStatus(m);
      html += "<tr><td><strong>" + esc(m.name) + "</strong></td>" +
        '<td><span class="badge ' + tier + '">' + TIER_LABELS[tier] + "</span></td>" +
        '<td><span class="badge ' + status + '">' + STATUS_LABELS[status] + "</span></td>" +
        "<td>" + fmt(m.visits) + "</td><td>" + money(m.spend) + "</td><td>" + fmt(m.points) +
        "</td><td>" + (m.lastDays === 0 ? "Today" : fmt(m.lastDays) + "d ago") + "</td><td>" +
        fmt(m.referrals) + "</td>" +
        '<td><button type="button" class="row-btn" data-action="visit" data-id="' + m.id + '">+ Visit</button> ' +
        '<button type="button" class="row-btn" data-action="redeem" data-id="' + m.id + '">Redeem 1,000</button> ' +
        '<button type="button" class="delete-btn" data-action="delete" data-id="' + m.id +
        '" aria-label="Delete ' + esc(m.name) + '">×</button></td></tr>';
    });
    el("memberTable").innerHTML = html + "</tbody>";
  }

  function renderGoalAdvice(inp, r, health, proj) {
    var target = num(state.target, 0);
    var box = el("goalResult");
    if (r.netPerMember <= 0) {
      box.innerHTML = "On the current design each member loses about <strong>" +
        money(Math.abs(r.netPerMember)) + "</strong> a year, so no enrolment level reaches " +
        money(target) + ". Fix the economics first: trim the point value, raise the lift " +
        "with a better offer, or cut the running cost.";
    } else {
      var neededMembers = target / r.netPerMember;
      var neededRate = inp.baseCustomers > 0 ? neededMembers / inp.baseCustomers * 100 : Infinity;
      box.innerHTML = 'To add <span class="big">' + money(target) + "</span> of annual profit you need about <strong>" +
        fmt(neededMembers) + " members</strong> — " + pct(neededRate) + " of your " +
        fmt(inp.baseCustomers) + " active customers. " +
        (neededRate <= inp.enrolRate
          ? "Your current plan (" + pct(inp.enrolRate) + " joining) already clears it."
          : neededRate <= 100
            ? "That is above the " + pct(inp.enrolRate) + " currently planned — push sign-ups at the till and in every receipt/message."
            : "That is more members than you have customers — grow the base or improve profit per member first.");
    }

    var advice = [];
    if (r.net < 0) {
      advice.push("Do not launch yet: the programme loses " + money(Math.abs(r.net)) +
        " a year on these numbers. The fastest fixes are a lower point value, a smaller referral reward, or a cheaper running cost — re-run the numbers after each change.");
    } else {
      advice.push("The design pays: " + money(r.net) + " net a year at a " + fmt(r.roi, 1) +
        "× return on programme cost. Protect that margin — review redemption and lift monthly, not yearly.");
    }
    if (inp.enrolRate < 35) {
      advice.push("Enrolment is the bottleneck at " + pct(inp.enrolRate) +
        ". Train every staff member to offer sign-up at payment, put a QR code on receipts and the counter, and mention it in booking confirmations.");
    } else {
      advice.push("Enrolment at " + pct(inp.enrolRate) +
        " is workable. Keep the sign-up to one step (phone number only) — every extra field costs members.");
    }
    var pointsPerVisit = r.memberTicket * inp.pointsPerDollar;
    var visitsToReward = pointsPerVisit > 0 ? 1000 / pointsPerVisit : Infinity;
    if (visitsToReward > inp.visitsPerYear) {
      advice.push("The first reward takes about " + fmt(visitsToReward, 1) +
        " visits — longer than a year of normal visits. Members will forget the programme exists; raise the earn rate or add a smaller early reward.");
    } else {
      advice.push("The first " + money2(1000 * inp.pointValueCents / 100) + " reward arrives after about " +
        fmt(visitsToReward, 1) + " visits — soon enough to feel real. Celebrate that first redemption in your messages.");
    }
    if (inp.redemptionRate > 85) {
      advice.push("Redemption at " + pct(inp.redemptionRate) +
        " leaves almost no breakage, so rewards cost nearly their full face value. That is honest but expensive — check the point value still leaves margin.");
    } else if (inp.redemptionRate < 50) {
      advice.push("Only " + pct(inp.redemptionRate) +
        " of points are redeemed. High breakage flatters the maths but usually means members cannot reach a reward — make redemption easier before trusting the profit figure.");
    }
    if (inp.referralReward > inp.cac) {
      advice.push("The referral reward (" + money(inp.referralReward) +
        ") costs more than winning a customer the normal way (" + money(inp.cac) +
        " CAC). Referrals should be your cheapest channel — bring the reward below CAC.");
    } else {
      advice.push("Referrals are efficient: " + money(inp.referralReward) + " of reward against " +
        money(inp.cac) + " CAC avoids about " + money(r.cacSaved) +
        " of acquisition spend a year. Ask for the referral right after a great visit, not in a monthly blast.");
    }
    if (proj.breakEvenMonth && proj.breakEvenMonth > 6) {
      advice.push("Break-even lands in month " + proj.breakEvenMonth +
        ". A smaller sign-up bonus or a launch offer tied to a second visit would pull that forward.");
    }
    if (health.total < 55) {
      advice.push("Health score is " + health.total +
        "/100 — improve the weakest component in section 2 before spending on launch promotion.");
    }
    el("adviceList").innerHTML = advice.map(function (a) { return "<li>" + esc(a) + "</li>"; }).join("");
  }

  function render() {
    var inp = state.inputs;
    var r = calc(inp);
    var health = healthScore(inp, r);
    renderPresets();
    syncInputs();
    renderForecast(inp, r, health);
    renderScenarios(inp);
    var proj = renderProjection(inp, r);
    renderTiers(inp, r);
    renderWinback(inp, r);
    renderMembers(inp);
    renderGoalAdvice(inp, r, health, proj);
    save();
    return { r: r, health: health, proj: proj };
  }

  // ---------- Actions ----------
  function copyText(text, successMsg) {
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); toast(successMsg); }
      catch (e) { toast("Copy failed — select the text manually."); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(successMsg); }, fallback);
    } else fallback();
  }

  function buildReport() {
    var inp = state.inputs;
    var r = calc(inp);
    var health = healthScore(inp, r);
    var proj = projection(inp, r);
    var p = presetById(state.presetId);
    return [
      "LOYALTY & REFERRAL PROGRAMME — " + p.name + " (" + p.city + ")",
      "Prepared with LoyaltyFlow by FlowCraft Agency",
      "",
      "THE DESIGN",
      "• " + pct(inp.enrolRate) + " of " + fmt(inp.baseCustomers) + " active customers join (" + fmt(r.members) + " members)",
      "• Earn " + inp.pointsPerDollar + " points per $1; 1 point = " + inp.pointValueCents + "¢ (" +
        pct(r.effectiveEarnRate * 100, 2) + " of spend after tier multipliers)",
      "• Tiers: Bronze for all, Silver from " + money(inp.silverAt) + "/yr (1.25× points), Gold from " +
        money(Math.max(inp.silverAt, inp.goldAt)) + "/yr (1.5× points)",
      "• Referral reward " + money(inp.referralReward) + " per new customer; sign-up bonus " + money(inp.signupBonus),
      "",
      "THE ECONOMICS (steady year)",
      "• Extra visits: " + fmt(r.extraVisits) + " · Extra revenue: " + money(r.incrementalRevenue),
      "• Referral customers: " + fmt(r.referrals) + " (avoids " + money(r.cacSaved) + " of acquisition cost)",
      "• Rewards redeemed: " + money(r.rewardCost) + " · Referral rewards: " + money(r.referralRewardCost) +
        " · Running cost: " + money(r.programCost),
      "• Net programme profit: " + money(r.net) + " a year (" + fmt(r.roi, 1) + "× return on programme cost)",
      "• Member value " + money(r.ltvMember) + "/yr vs " + money(r.ltvBase) + "/yr for non-members",
      "• Launch year net: " + money(proj.year1Net) +
        (proj.breakEvenMonth ? " · break-even month " + proj.breakEvenMonth : " · no break-even in year 1"),
      "• Programme health: " + health.total + "/100",
      "",
      "Estimates based on the assumptions above — review member visits, redemption and referrals monthly."
    ].join("\n");
  }

  function exportCsv() {
    var inp = state.inputs;
    var lines = [["Name", "Tier", "Status", "Visits per year", "Spend per year ($)", "Points", "Points value ($)", "Days since last visit", "Referrals"].join(",")];
    state.members.forEach(function (m) {
      lines.push([
        '"' + m.name.replace(/"/g, '""') + '"',
        TIER_LABELS[memberTier(m)],
        STATUS_LABELS[memberStatus(m)],
        m.visits, m.spend, m.points,
        (m.points * inp.pointValueCents / 100).toFixed(2),
        m.lastDays, m.referrals
      ].join(","));
    });
    var blob = new Blob([lines.join("\n")], { type: "text/csv" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "loyaltyflow-members.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast("Members CSV exported.");
  }

  // ---------- Events ----------
  el("presetRow").addEventListener("click", function (event) {
    var btn = event.target.closest ? event.target.closest("[data-preset]") : null;
    if (!btn) return;
    var p = presetById(btn.getAttribute("data-preset"));
    state.presetId = p.id;
    state.inputs = JSON.parse(JSON.stringify(p.inputs));
    state.members = seedMembers(p);
    render();
    toast(p.name + " loaded — member list reseeded for this business.");
  });

  INPUT_KEYS.forEach(function (k) {
    var input = el("in" + k.charAt(0).toUpperCase() + k.slice(1));
    if (!input) return;
    input.addEventListener("input", function () {
      state.inputs[k] = num(input.value, 0);
      render();
    });
  });
  el("inEnrolRateRange").addEventListener("input", function (event) {
    state.inputs.enrolRate = num(event.target.value, state.inputs.enrolRate);
    render();
  });
  el("inTarget").addEventListener("input", function (event) {
    state.target = num(event.target.value, 0);
    render();
  });
  el("segmentSelect").addEventListener("change", function (event) {
    state.segment = event.target.value;
    render();
  });
  el("channelSelect").addEventListener("change", function (event) {
    state.channel = event.target.value;
    render();
  });
  ["memberSearch", "tierFilter", "statusFilter"].forEach(function (id) {
    el(id).addEventListener("input", function () { renderMembers(state.inputs); });
    el(id).addEventListener("change", function () { renderMembers(state.inputs); });
  });

  el("memberTable").addEventListener("click", function (event) {
    var btn = event.target.closest ? event.target.closest("[data-action]") : null;
    if (!btn) return;
    var id = btn.getAttribute("data-id");
    var member = null;
    state.members.forEach(function (m) { if (m.id === id) member = m; });
    if (!member) return;
    var action = btn.getAttribute("data-action");
    var inp = state.inputs;
    if (action === "visit") {
      var spend = inp.ticket * (1 + inp.ticketLift / 100);
      var tier = DATA.tiers.filter(function (t) { return t.id === memberTier(member); })[0];
      var earned = Math.round(spend * inp.pointsPerDollar * tier.multiplier);
      member.visits += 1;
      member.spend += Math.round(spend);
      member.points += earned;
      member.lastDays = 0;
      render();
      toast(member.name + " visited — earned " + fmt(earned) + " points (" + tier.name + " rate).");
    } else if (action === "redeem") {
      if (member.points < 1000) {
        toast(member.name + " needs " + fmt(1000 - member.points) + " more points to redeem 1,000.");
        return;
      }
      member.points -= 1000;
      render();
      toast(member.name + " redeemed 1,000 points for " + money2(1000 * inp.pointValueCents / 100) + ".");
    } else if (action === "delete") {
      state.members = state.members.filter(function (m) { return m.id !== id; });
      render();
      toast(member.name + " removed from the member list.");
    }
  });

  el("memberForm").addEventListener("submit", function (event) {
    event.preventDefault();
    var name = el("mfName").value.trim();
    if (!name) return;
    memberSeq += 1;
    state.members.push({
      id: "m" + memberSeq,
      name: name,
      visits: Math.max(0, Math.round(num(el("mfVisits").value, 0))),
      spend: Math.max(0, Math.round(num(el("mfSpend").value, 0))),
      points: Math.max(0, Math.round(num(el("mfPoints").value, 0))),
      lastDays: Math.max(0, Math.round(num(el("mfLastDays").value, 0))),
      referrals: 0
    });
    event.target.reset();
    render();
    toast(name + " added as a member.");
  });

  el("copyReportBtn").addEventListener("click", function () {
    copyText(buildReport(), "Client-ready report copied.");
  });
  el("copyMessageBtn").addEventListener("click", function () {
    copyText(buildMessage(state.inputs), "Message copied — replace [Name] before sending.");
  });
  el("csvBtn").addEventListener("click", exportCsv);
  el("printBtn").addEventListener("click", function () { window.print(); });
  el("resetBtn").addEventListener("click", function () {
    state = defaultState();
    el("memberSearch").value = "";
    el("tierFilter").value = "all";
    el("statusFilter").value = "all";
    render();
    toast("Demo data reset to Glow Studio Salon.");
  });

  render();
})();
