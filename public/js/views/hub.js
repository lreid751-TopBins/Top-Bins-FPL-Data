import { S, n, f1, f2, signed, teamResults, teamForm, teamSeasonXG, saveTheme } from "../store.js";
import { $, $$, esc, statCard, availabilityFlag, teamCrest, metricFlash } from "../ui.js";
import { projectPlayer } from "../projection.js";
import { lineChart } from "../charts.js";
import { aggregate } from "./teams.js";
import { fmtRank, isManagerLoading, rankTrendPoints } from "./squad.js";

const MIN_MINS = 270; // same floor Player Finder defaults to, keeps small-sample noise out

function gw() {
  return S.nextGw || S.currentGw || 1;
}

// Exported - Analytics' own season-rank section jumps to My Team the same
// way, via a real click on the nav tab rather than touching S.ui.tab itself.
//
// The optional state argument is what turns a nav jump into a handoff: the
// Hub's job is "what's worth looking at", and a link that lands you on a
// tab's default view makes you redo the filtering you just read. Applied
// before the click so the destination renders pre-filtered rather than
// flashing its own defaults first.
export function goTo(tab, state = null) {
  if (state) Object.assign(S.ui, state);
  // Targets [data-tab] rather than .tab: since the nav became four doors,
  // the top-level buttons name a door and only the sub-nav names a page.
  // The sub-nav button for a page in another door is hidden, but clicking
  // it still fires its handler, which switches the door too - so a
  // hand-off from the Hub reaches any page regardless of where it lives.
  document.querySelector(`[data-tab="${tab}"]`)?.click();
}

/** A Hub link that carries context: `data-goto` plus the UI state the
 *  destination should adopt, JSON in a data attribute so the markup stays
 *  declarative and wire() needs no per-card knowledge. */
function gotoAttrs(tab, state) {
  return `data-goto="${esc(tab)}" data-goto-state="${esc(JSON.stringify(state))}"`;
}

/* ---------------- Latest video ----------------
   Purely decorative cross-promotion, not app data - if the feed didn't load
   (or hasn't loaded yet), this just doesn't render rather than showing an
   empty or broken state. See store.js's load() for where S.latestVideo is
   fetched (the channel's public upload feed, no API key). */
function latestVideoBanner() {
  const v = S.latestVideo;
  if (!v) return "";
  return `<a class="latest-video" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">
    <img class="latest-video-thumb" src="${esc(v.thumbnail)}" alt="" loading="lazy">
    <div class="latest-video-body">
      <div class="latest-video-eyebrow">Latest video</div>
      <div class="latest-video-title">${esc(v.title)}</div>
    </div>
    <span class="latest-video-play" aria-hidden="true">▶</span>
  </a>`;
}

export function renderHub(root) {
  root.innerHTML = `
    <div class="eyebrow">This gameweek</div>
    <div class="section-head">
      <h2>Hub</h2>
      <div class="hint">GW${gw()} · everything worth knowing before you touch the other tabs.</div>
    </div>

    ${latestVideoBanner()}

    <div class="hub-grid">
      ${leagueTableWidget()}
      ${rankWidget()}
      ${fixturesWidget()}
      ${captaincyWidget()}
      ${teamShapeWidget()}
      ${performersWidget()}
      ${availabilityWidget()}
      ${priceMoversWidget()}
      ${themeWidget()}
    </div>
  `;

  $$("[data-goto]", root).forEach((el) => {
    el.onclick = () => {
      const raw = el.dataset.gotoState;
      goTo(el.dataset.goto, raw ? JSON.parse(raw) : null);
    };
  });
  // Stepping a gameweek re-renders the Hub rather than just this card:
  // renderHub() is cheap and rebuilding one widget in place would leave
  // the card's own listeners dangling.
  const stepTo = (next) => {
    S.ui.hubFxGw = Math.min(38, Math.max(1, next));
    renderHub(root);
  };
  $$("[data-hubfx]", root).forEach((el) => {
    el.onclick = () => stepTo((S.ui.hubFxGw || gw()) + Number(el.dataset.hubfx));
  });
  const jump = $("[data-hubfx-jump]", root);
  if (jump) jump.onchange = () => stepTo(Number(jump.value));
  const back = $("[data-hubfx-live]", root);
  if (back) back.onclick = () => stepTo(gw());

  $$("[data-theme-pick]", root).forEach((el) => {
    el.onclick = () => { saveTheme(el.dataset.themePick); renderHub(root); };
  });
}

/* ---------------- Club colour theme picker ---------------- */
// Codes match S.teamList's short names. Colours are inspired by each
// club's identity, not official branding - see styles.css for the palette
// and the footer's "not affiliated" note.
const CLUB_THEMES = [
  { code: "ARS", name: "Arsenal" }, { code: "AVL", name: "Aston Villa" },
  { code: "BOU", name: "Bournemouth" }, { code: "BRE", name: "Brentford" },
  { code: "BHA", name: "Brighton" }, { code: "BUR", name: "Burnley" },
  { code: "CHE", name: "Chelsea" }, { code: "CRY", name: "Crystal Palace" },
  { code: "EVE", name: "Everton" }, { code: "FUL", name: "Fulham" },
  { code: "LEE", name: "Leeds" }, { code: "LIV", name: "Liverpool" },
  { code: "MCI", name: "Man City" }, { code: "MUN", name: "Man Utd" },
  { code: "NEW", name: "Newcastle" }, { code: "NFO", name: "Nott'm Forest" },
  { code: "SUN", name: "Sunderland" }, { code: "TOT", name: "Tottenham" },
  { code: "WHU", name: "West Ham" }, { code: "WOL", name: "Wolves" },
];

function themeWidget() {
  const current = S.ui.theme;
  const pick = (code, label, crestHtml) => `<button class="theme-pick ${current === code ? "on" : ""}" data-theme-pick="${code}">
    ${crestHtml}<span>${esc(label)}</span>
  </button>`;

  return `<div class="chart-box hub-w hub-w-wide">
    <h3>Club colours</h3>
    <p class="cap">
      Swap the gold accent for your club's - the badge, captain armband, buttons, wherever gold shows up.
      The pitch always stays green; this is inspired by each club's colours, not their official branding.
    </p>
    <div class="theme-picker">
      ${pick("", "Top Bins", `<span class="theme-dot" style="background:#e7c15e"></span>`)}
      ${CLUB_THEMES.map((c) => {
        const team = S.teamList.find((t) => t.short === c.code);
        const crest = team ? teamCrest(team.id, 16) : `<span class="theme-dot"></span>`;
        return pick(c.code, c.name, crest);
      }).join("")}
    </div>
  </div>`;
}

/* ---------------- Live Premier League table ---------------- */
function leagueTableWidget() {
  const rows = S.teamList
    .map((t) => {
      const r = teamResults(t.id, { from: 1, to: S.currentGw || 38 });
      const x = teamSeasonXG(t.id);
      return { team: t, ...r, xgd: x.xg - x.xgc };
    })
    .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);

  return `<div class="chart-box hub-w hub-w-wide">
    <h3>Premier League table</h3>
    <p class="cap">
      Live standings from finished fixtures. xGD is xG created minus xGC conceded, season to date - a big gap
      from GD is a team the table is flattering or shortchanging versus their underlying numbers.
    </p>
    <div class="twrap" style="max-height:52vh">
      <table>
        <thead>
          <tr>
            <th style="text-align:left">Team</th>
            <th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th>
            <th title="xG created minus xGC conceded, season to date">xGD</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r, i) => `<tr>
            <td class="name">
              <span class="hub-team-cell">
                <span class="sub-t">${i + 1}</span>${teamCrest(r.team.id, 18)}${esc(r.team.name)}
                <span class="sub-t">${esc(r.team.short)}</span>
              </span>
            </td>
            <td>${r.gp}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td>
            <td class="${r.gd >= 0 ? "pos" : "neg"}">${signed(r.gd)}</td>
            <td style="color:var(--gold);font-weight:700">${r.pts}</td>
            <td class="${r.xgd >= 0 ? "pos" : "neg"}">${signed(+f2(r.xgd))}</td>
          </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
    <button class="hub-goto" data-goto="teams" style="margin-top:12px">See the full Team Data Room →</button>
  </div>`;
}

/* ---------------- Fixtures for the gameweek ----------------
   Rebuilt from the old eight-tab-era widget, which spent 58% of every row
   on empty space: home hugged the left of a 1fr column, away the right of
   another, and the "v" floated between them with 143px of nothing either
   side. Now the pairing is one tight unit and the day is a left rail, so
   the row is read as "SAT / 15:00 / MUN v EVE" rather than scanned across.

   Three things it gained:
   - a stepper across all 38 gameweeks, reusing the Planner's .gw-nav
   - scores instead of difficulty once a gameweek has been played, because
     a difficulty rating is meaningless after the fact
   - a form line per team, replacing the old difficulty dot */

const TOTAL_GWS = 38;

/** Five bars, oldest to newest. Colour says the result; HEIGHT says it
 *  again, because win-green against loss-red measures 1.25:1 - all but
 *  identical in greyscale and to a red-green colour blind reader, which
 *  is roughly one man in twelve. The skyline carries it either way. */
function formLine(results) {
  if (!results.length) return `<i class="hfx-form hfx-form-none" title="No matches played yet"></i>`;
  const label = results.join("") + " (oldest first)";
  return `<i class="hfx-form" title="Form: ${esc(label)}">${results
    .map((r) => `<s class="f${r}"></s>`)
    .join("")}</i>`;
}

function fixturesWidget() {
  const live = gw();
  const g = S.ui.hubFxGw || live;
  const rows = S.fixtures
    .filter((f) => f.event === g)
    .sort((a, b) => new Date(a.kickoff_time) - new Date(b.kickoff_time));

  const withFixture = new Set(rows.flatMap((f) => [f.team_h, f.team_a]));
  const blanking = S.teamList.filter((t) => !withFixture.has(t.id));

  const dayOf = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }).toUpperCase() : "TBC");
  const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "TBC");

  const days = new Map();
  for (const f of rows) {
    const key = dayOf(f.kickoff_time);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(f);
  }

  // Side of a pairing. Mirrored for the away team so the two form lines
  // sit either side of the result and can be compared in one glance.
  const side = (id, flip) => {
    const short = esc(S.teams[id]?.short || "?");
    const fm = formLine(teamForm(id, { before: g }));
    const name = `<b>${short}</b>`;
    return `<span class="hfx-side">${flip ? `${fm}${name}${teamCrest(id, 18)}` : `${teamCrest(id, 18)}${name}${fm}`}</span>`;
  };

  const match = (f) => {
    const played = f.finished && f.team_h_score != null;
    const middle = played
      ? `<i class="hfx-score">${f.team_h_score}&ndash;${f.team_a_score}</i>`
      : `<i class="hfx-v">v</i>`;
    return `<span class="hfx-match">${side(f.team_h, false)}${middle}${side(f.team_a, true)}</span>`;
  };

  const nav = `<div class="gw-nav">
    <button class="gw-nav-btn" data-hubfx="-1" ${g <= 1 ? "disabled" : ""} aria-label="Previous gameweek">&#9664;</button>
    <select class="gw-nav-label mono hfx-select" data-hubfx-jump aria-label="Jump to a gameweek">
      ${Array.from({ length: TOTAL_GWS }, (_, i) => `<option value="${i + 1}" ${i + 1 === g ? "selected" : ""}>GW${i + 1}</option>`).join("")}
    </select>
    <button class="gw-nav-btn" data-hubfx="1" ${g >= TOTAL_GWS ? "disabled" : ""} aria-label="Next gameweek">&#9654;</button>
    ${g === live ? "" : `<button class="hfx-back" data-hubfx-live aria-label="Back to the live gameweek">GW${live} &#8635;</button>`}
  </div>`;

  return `<div class="chart-box hub-w">
    <div class="hfx-head"><h3>Fixtures</h3>${nav}</div>
    ${
      rows.length
        ? `<div class="hfx-wrap">${[...days.entries()]
            .map(([day, list]) => {
              // "Mon, 1 Mar" -> weekday on top, date beneath. The comma has
              // to be stripped: toLocaleDateString puts one after the
              // weekday in most locales and splitting on spaces keeps it.
              const parts = day.split(" ");
              const weekday = (parts[0] || day).replace(/,$/, "");
              return `<div class="hfx-day">
          <div class="hfx-rail"><b>${esc(weekday)}</b><span>${esc(parts.slice(1).join(" "))}</span></div>
          <div class="hfx-list">${list
            .map((f) => `<div class="hfx-row"><span class="hfx-time">${timeOf(f.kickoff_time)}</span>${match(f)}</div>`)
            .join("")}</div>
        </div>`;
            })
            .join("")}</div>`
        : `<p class="hint">Nothing scheduled yet for GW${g}.</p>`
    }
    ${blanking.length ? `<p class="hint" style="margin-top:10px">Blank this week: ${blanking.map((t) => esc(t.short)).join(", ")}</p>` : ""}
    <button class="hub-goto" data-goto="fixtures" style="margin-top:8px">See the full run &rarr;</button>
  </div>`;
}

/* ---------------- Captaincy shortlist ---------------- */
// Abbreviates a transfer count: 45231 -> "45.2k".
const fmtTransfers = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v));

function captaincyWidget() {
  const g = gw();
  const rows = S.players
    // xMin >= 60: expected to start next gameweek. minutes >= MIN_MINS: their
    // season-to-date rate stats (xg90 etc, which the projection is built on)
    // aren't a tiny, noisy sample - otherwise one lucky cameo can produce an
    // xg90 spike that blows up the whole projection.
    .filter((p) => p.xMin >= 60 && p.minutes >= MIN_MINS)
    .map((p) => ({ p, attack: projectPlayer(p, 1, g).attack }))
    // Ranked by attacking returns (goals + assists, fixture-adjusted), not
    // total points - total also folds in appearance and clean-sheet points,
    // which gives a defender in a great fixture the same "safe floor" a
    // captain pick doesn't actually need, and can crowd out genuine goal
    // threats that carry more of the ceiling you're captaining for.
    .sort((a, b) => b.attack - a.attack)
    // Eight, not six - a longer shortlist so this widget runs about the same
    // length as Fixtures next to it, rather than leaving a short column.
    .slice(0, 8);

  return `<div class="chart-box hub-w">
    <h3>Captaincy shortlist</h3>
    <p class="cap">
      Ranked by attacking returns for GW${g} alone (goals + assists, not clean sheets or
      appearance points) - the same engine the Planner uses. Ownership is season-to-date;
      the arrow is net transfers in or out over the last day.
    </p>
    <div class="hub-list">
      ${rows
        .map((r, i) => {
          const nt = r.p.netTransfers;
          const trend = nt
            ? `<span class="hub-trend-tag ${nt > 0 ? "pos" : "neg"}">${nt > 0 ? "▲" : "▼"} ${fmtTransfers(Math.abs(nt))}</span>`
            : "";
          return `<div class="hub-row">
        <span class="hub-rank">${i + 1}</span>
        <span class="hub-name-col">
          <span class="hub-name-top">${esc(r.p.name)}${availabilityFlag(r.p)}</span>
          <span class="hub-name-sub sub-t">${esc(r.p.short)} · ${f1(r.p.selected)}% owned ${trend}</span>
        </span>
        <span class="hub-val gold">${r.attack.toFixed(1)}</span>
      </div>`;
        })
        .join("")}
    </div>
  </div>`;
}

/* ---------------- Your season: overall rank, trend, mini-leagues ---------------- */
function rankWidget() {
  if (!S.entry) {
    // Second thing on the page, with a real button rather than a small
    // text link - this is the one thing a first-time visitor actually
    // needs to do something with, so it shouldn't depend on scrolling
    // past three other widgets to find it. Offers both paths, since
    // "connect" only makes sense if they already play FPL - someone
    // starting fresh wants the Planner instead. Stays narrow (hub-w, not
    // hub-w-wide) to match the connected/hero card's width - keeps this
    // pairing up with Fixtures in the two-column grid instead of forcing
    // its own full row, which otherwise leaves a gap before Best performers.
    return `<div class="chart-box hub-w">
      <h3>Your season</h3>
      <p class="cap">Overall rank, its trend, and where you stand in your mini-leagues - once you're connected.</p>
      <div class="hub-cta-actions">
        <button class="btn primary" data-goto="squad">Connect your FPL team →</button>
        <button class="btn ghost" data-goto="planner">Or build a squad in the Planner →</button>
      </div>
    </div>`;
  }

  const rank = n(S.entry.summary_overall_rank);
  const history = S.history?.current || [];
  const prevRank = history.length > 1 ? n(history.at(-2).overall_rank) : null;
  const delta = prevRank != null && rank ? prevRank - rank : null; // positive = improved

  const { points: trendPts, improving: trendImproving } = rankTrendPoints(history);

  const leagues = (S.entry.leagues?.classic || []).slice(0, 6);

  return `<div class="chart-box hub-w hero ${isManagerLoading() ? "is-loading" : ""}">
    <h3>Your season</h3>
    <p class="cap">${esc(S.entry.name || "My Team")}</p>
    <div class="hub-rank-head">
      <div>
        <div class="hub-rank-big">${metricFlash("hub-rank", rank, fmtRank(rank))}</div>
        <div class="hint">overall rank${delta != null ? ` · <span class="${delta >= 0 ? "pos" : "neg"}">${delta >= 0 ? "▲" : "▼"} ${Math.abs(delta).toLocaleString()}</span> last GW` : ""}</div>
      </div>
    </div>
    ${
      trendPts.length > 1
        ? `<div style="margin:6px 0 10px">${lineChart(trendPts, {
            color: trendImproving ? "var(--pos)" : "var(--neg)",
            fmt: (v) => fmtRank(-v),
          })}</div>`
        : ""
    }
    <button class="hub-goto" ${gotoAttrs("analytics", {
      // fPos, not anPos - the position filter is shared across tabs now, so
      // this handoff has to clear the shared key or a position left set in
      // Player Finder would silently narrow "your squad against the league".
      anExpScope: "squadVsAll", anExpX: "xgi", anExpY: "gi", fPos: "", anMaxOwn: 100,
    })} style="margin-top:10px">See your squad against the league &rarr;</button>
    ${
      leagues.length
        ? `<div class="hub-list" style="margin-top:8px">${leagues
            .map((l) => {
              const cur = n(l.entry_rank);
              const prev = n(l.entry_last_rank);
              const ldelta = prev && cur ? prev - cur : 0;
              return `<div class="hub-row">
          <span class="hub-name">${esc(l.name)}</span>
          <span class="hub-val ${ldelta > 0 ? "pos" : ldelta < 0 ? "neg" : ""}">
            ${cur ? cur.toLocaleString() : "—"}
            ${ldelta ? `<span class="sub-t">${ldelta > 0 ? "▲" : "▼"}${Math.abs(ldelta).toLocaleString()}</span>` : ""}
          </span>
        </div>`;
            })
            .join("")}</div>`
        : `<p class="hint" style="margin-top:8px">Not in any classic mini-leagues yet.</p>`
    }
  </div>`;
}

/* ---------------- Best performers ---------------- */
function performersWidget() {
  const pool = S.players.filter((p) => p.minutes >= MIN_MINS);
  const top = (key, n2 = 5) => [...pool].sort((a, b) => b[key] - a[key]).slice(0, n2);

  // Each column is the top five of a Player Finder sort - so the heading
  // is a link to that exact view rather than a dead label. Only columns
  // whose metric Player Finder can actually sort by get one; "Pts / match"
  // has no equivalent column there, so it stays plain rather than landing
  // you on an approximation of what you clicked.
  const col = (title, help, key, fmt, list, goto = null) => `<div class="hub-col">
    <div class="hub-col-h" title="${esc(help)}">${
      goto
        ? `<button class="hub-col-link" ${gotoAttrs("scout", goto)}>${esc(title)} &rarr;</button>`
        : esc(title)
    }</div>
    ${list
      .map(
        (p) => `<div class="hub-row">
      <span class="hub-name">${esc(p.name)} <span class="sub-t">${esc(p.short)}</span></span>
      <span class="hub-val">${fmt(p[key])}</span>
    </div>`
      )
      .join("")}
  </div>`;

  return `<div class="chart-box hub-w hub-w-wide">
    <h3>Best performers</h3>
    <p class="cap">Minimum ${MIN_MINS} minutes played, so small samples don't crowd the list.</p>
    <div class="hub-cols">
      ${col("DEFCON /90", "Defensive contributions per 90", "defcon90", (v) => f1(v), top("defcon90"), {
        per90: true, scoutSort: { k: "defcon90", dir: -1 }, fPos: "", fWatchOnly: false,
      })}
      ${col("xGI /90", "Expected goal involvements per 90", "xgi90", (v) => f2(v), top("xgi90"), {
        per90: true, scoutSort: { k: "xgi90", dir: -1 }, fPos: "", fWatchOnly: false,
      })}
      ${col("Pts / match", "FPL's own points-per-game figure", "ppg", (v) => f1(v), top("ppg"))}
    </div>
  </div>`;
}

/* ---------------- Team shape ---------------- */
function teamShapeWidget() {
  const data = aggregate(null);
  const top = (key, asc = false) => [...data].sort((a, b) => (asc ? a[key] - b[key] : b[key] - a[key]))[0] || {};
  const bestAtk = top("xg");
  const bestDef = top("xgc", true);
  const hot = top("gmxg");
  const cold = top("gmxg", true);

  return `<div class="chart-box hub-w">
    <h3>Team shape</h3>
    <p class="cap">Season to date. Switch to Teams for a gameweek-windowed view.</p>
    <div class="cards" style="margin-bottom:0">
      ${statCard("Most chances created", `<span style="font-size:18px">${esc(bestAtk.name || "—")}</span>`, `${f2(bestAtk.xg || 0)} xG`, true)}
      ${statCard("Meanest defence", `<span style="font-size:18px">${esc(bestDef.name || "—")}</span>`, `${f2(bestDef.xgc || 0)} xGC`)}
      ${statCard("Finishing hot", `<span style="font-size:18px">${esc(hot.name || "—")}</span>`, `${signed(+f2(hot.gmxg || 0))} G−xG`)}
      ${statCard("Due a correction", `<span style="font-size:18px">${esc(cold.name || "—")}</span>`, `${signed(+f2(cold.gmxg || 0))} G−xG`)}
    </div>
    <button class="hub-goto" data-goto="teams" style="margin-top:12px">See the full Team Data Room →</button>
  </div>`;
}

/* ---------------- Availability watch ---------------- */
function availabilityWidget() {
  const flagged = S.players
    .filter((p) => p.status !== "a")
    .sort((a, b) => b.selected - a.selected)
    .slice(0, 8);

  return `<div class="chart-box hub-w">
    <h3>Availability watch</h3>
    <p class="cap">Flagged doubtful, injured or suspended, most-owned first.</p>
    ${
      flagged.length
        ? `<div class="hub-list">${flagged
            .map(
              (p) => `<div class="hub-row hub-row-wrap">
          <span class="hub-name">${esc(p.name)}${availabilityFlag(p)} <span class="sub-t">${esc(p.short)} · ${f1(p.selected)}% owned</span></span>
          ${p.news ? `<span class="hub-news">${esc(p.news)}</span>` : ""}
        </div>`
            )
            .join("")}</div>`
        : `<p class="hint">Nothing flagged right now.</p>`
    }
  </div>`;
}

/* ---------------- Price movers ---------------- */
function priceMoversWidget() {
  if (!S.priceDataAvailable) {
    return `<div class="chart-box hub-w">
      <h3>Price movers</h3>
      <p class="hint">No price snapshot yet — this fills in once the nightly snapshot has run twice.</p>
    </div>`;
  }

  const risers = S.players.filter((p) => p.priceMove > 0).sort((a, b) => b.priceMove - a.priceMove).slice(0, 5);
  const fallers = S.players.filter((p) => p.priceMove < 0).sort((a, b) => a.priceMove - b.priceMove).slice(0, 5);

  const list = (rows) =>
    rows.length
      ? rows
          .map(
            (p) => `<div class="hub-row">
        <span class="hub-name">${esc(p.name)} <span class="sub-t">${esc(p.short)}</span></span>
        <span class="hub-val ${p.priceMove >= 0 ? "pos" : "neg"}">${signed(+f1(p.priceMove))}</span>
      </div>`
          )
          .join("")
      : `<p class="hint">None over the last 14 days.</p>`;

  return `<div class="chart-box hub-w">
    <h3>Price movers</h3>
    <p class="cap">Last 14 days, from the nightly snapshot.</p>
    <div class="hub-cols">
      <div class="hub-col"><div class="hub-col-h">Risers</div>${list(risers)}</div>
      <div class="hub-col"><div class="hub-col-h">Fallers</div>${list(fallers)}</div>
    </div>
    <button class="hub-goto" ${gotoAttrs("scout", {
      scoutSort: { k: "priceMove", dir: -1 }, fPos: "", fWatchOnly: false,
    })} style="margin-top:12px">See every price move &rarr;</button>
  </div>`;
}
