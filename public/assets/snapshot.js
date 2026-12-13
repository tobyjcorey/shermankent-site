/* ===========================================================================
   Snapshot request panel.

   Two public endpoints, both already live, neither written for this:

     POST /api/public/url-validate      the check step. Same normalize and
                                        preflight primitives every paid Stripe
                                        flow uses. Returns the resolved domain
                                        and, when it can read the page, the
                                        brand name.
     POST /api/public/snapshot/request  the submit. Runs the governor, mints
                                        the verify token, sends the email.
                                        Nothing analyses anything until the
                                        emailed link is clicked.

   This file adds no rules of its own. Every message below is the one the
   server returned, or a one-line restatement of a server reason code. The
   client-side checks are only there to keep an obviously-empty field from
   spending a round trip; the server decides.

   No spinner. The design system allows one transition and it belongs to the
   theme, so progress is reported in words.
   ======================================================================== */
(function () {
  "use strict";

  var API = "https://app.shermankent.ai";

  function init(root) {
    var $ = function (sel) { return root.querySelector(sel); };
    var stages = ["shut", "url", "who", "done"];
    function show(name) {
      stages.forEach(function (s) {
        var el = root.querySelector('[data-stage="' + s + '"]');
        if (el) el.hidden = s !== name;
      });
    }

    var open = $('[data-act="open"]');
    var url = $('[data-f="url"]');
    var urlNote = $('[data-n="url"]');
    var check = $('[data-act="check"]');
    var urlOk = $('[data-f="url-ok"]');
    var okNote = $('[data-n="ok"]');
    var change = $('[data-act="change"]');
    var email = $('[data-f="email"]');
    var emailNote = $('[data-n="email"]');
    var company = $('[data-f="company"]');
    var go = $('[data-act="go"]');
    var again = $('[data-act="again"]');
    var res = $('[data-res]');
    var resK = $('[data-res="k"]');
    var resH = $('[data-res="h"]');
    var resB = $('[data-res="b"]');

    var resolved = "";

    function note(el, text, kind) {
      el.textContent = text;
      el.className = "sk-note" + (kind ? " sk-note--" + kind : "");
    }

    /* ---- step 1: the website, alone ---------------------------------- */

    // Only enough to avoid spending a request on something obviously empty.
    // Everything that decides validity happens server-side.
    function looksEnterable(v) {
      v = (v || "").trim();
      return v.length > 2;
    }

    function paintUrl() {
      url.classList.remove("sk-inp--bad");
      if (!url.value.trim()) {
        note(urlNote, "We check it resolves before we ask you anything else.");
      }
      check.disabled = !looksEnterable(url.value);
    }

    // Reason codes come from the endpoint's documented contract. An
    // unrecognised code falls through to the server's own wording rather
    // than a guess.
    var REASON = {
      malformed_url: "That doesn't look like a website address. Try yourbrand.com.",
      unresolvable_host: "We couldn't find that domain. Check the spelling and try again.",
      unreachable_target: "We couldn't reach that address. Check it and try again."
    };

    function runCheck() {
      var raw = url.value.trim();
      if (!looksEnterable(raw)) { paintUrl(); return; }
      check.disabled = true;
      note(urlNote, "Checking " + raw.replace(/^https?:\/\//i, "") + "…", "run");

      fetch(API + "/api/public/url-validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: raw })
      }).then(function (r) {
        if (r.status === 429) { return { _rate: true }; }
        return r.json();
      }).then(function (d) {
        if (d._rate) {
          note(urlNote, "That's a lot of checks in a short time. Give it a minute.", "bad");
          url.classList.add("sk-inp--bad");
          check.disabled = false;
          return;
        }
        if (!d || d.valid !== true) {
          var code = d && d.reason;
          note(urlNote, REASON[code] || "We couldn't verify that address. Check it and try again.", "bad");
          url.classList.add("sk-inp--bad");
          check.disabled = false;
          return;
        }
        resolved = d.domain || raw;
        urlOk.value = resolved;
        // brand_name is best-effort on the server. When it read the page,
        // naming the brand back is worth more than saying "resolves".
        if (d.brand_name) {
          okNote.innerHTML = "Found <b></b>. <a href=\"#\" data-act=\"change\">Change</a>";
          okNote.querySelector("b").textContent = d.brand_name;
        } else {
          okNote.innerHTML = "Resolves. <a href=\"#\" data-act=\"change\">Change</a>";
        }
        okNote.className = "sk-note sk-note--ok";
        // The server's soft path: a bot-protected site is valid but could
        // not be previewed. Say so rather than letting it look perfect and
        // then take longer than promised.
        if (d.reachable === false) {
          var hedge = document.createElement("span");
          hedge.className = "sk-note";
          hedge.style.display = "block";
          hedge.textContent = "We couldn't preview this site, so the analysis may take a little longer.";
          okNote.appendChild(hedge);
        }
        wireChange();
        show("who");
        email.focus();
      }).catch(function () {
        note(urlNote, "We couldn't reach our checker just then. Try again in a moment.", "bad");
        check.disabled = false;
      });
    }

    function wireChange() {
      var c = root.querySelector('[data-act="change"]');
      if (!c) return;
      c.addEventListener("click", function (e) {
        e.preventDefault();
        show("url");
        check.disabled = false;
        url.focus();
        paintUrl();
      });
    }

    /* ---- step 2: who you are ----------------------------------------- */

    function emailEnterable(v) {
      return /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test((v || "").trim());
    }

    function paintEmail() {
      email.classList.remove("sk-inp--bad");
      note(emailNote, "We send the Snapshot here. One per address.");
      go.disabled = !emailEnterable(email.value);
    }

    function result(kind, head, body) {
      res.className = "sk-result" + (kind ? " sk-result--" + kind : "");
      resK.textContent = head[0];
      resH.textContent = head[1];
      resB.textContent = body;
      show("done");
    }

    function submit() {
      var addr = (email.value || "").trim();
      if (!emailEnterable(addr)) { paintEmail(); return; }
      go.disabled = true;
      note(emailNote, "Sending…", "run");

      fetch(API + "/api/public/snapshot/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: resolved,
          email: addr,
          company: (company.value || "").trim() || null
        })
      }).then(function (r) {
        return r.json().then(function (d) { return { s: r.status, d: d }; });
      }).then(function (o) {
        var d = o.d || {};

        // A 400 is an input verdict the server reached. It writes the
        // message; we show it rather than inventing one.
        if (o.s >= 400) {
          note(emailNote, d.detail || "That didn't go through. Check the address and try again.", "bad");
          email.classList.add("sk-inp--bad");
          go.disabled = false;
          return;
        }

        if (d.queued) {
          var place = d.queue_position
            ? "You're number " + d.queue_position + " in line."
            : "You're in the queue.";
          result("hold", ["In the queue", place],
            "We cap how many Snapshots run in a day so each one gets the full "
            + "sweep across all three models. We'll email " + addr
            + " the moment yours starts.");
          return;
        }

        if (d.existing) {
          if (d.kind === "l2_domain") {
            result("hold", ["Already run", "Someone has this domain."],
              d.message || ("A Snapshot already exists for " + resolved + "."));
          } else if (d.kind === "l1_email_signin") {
            result("hold", ["You already have one", "Sign in and it's there."],
              d.message || (addr + " already has a Snapshot. Nothing new to run, "
                + "and we haven't sent you an email."));
          } else {
            result("", ["Check your email", "Pick up where you left off."],
              d.message || (addr + " already has a Snapshot waiting. We've sent a "
                + "link to set a password and open it."));
          }
          return;
        }

        result("", ["Check your email", "One click and it starts."],
          "We've sent a link to " + addr + ". The analysis begins when you click "
          + "it, which is how we make sure a Snapshot is only ever spent on a "
          + "real address. We'll email you again when it's ready.");
      }).catch(function () {
        note(emailNote, "We couldn't reach our server just then. Try again in a moment.", "bad");
        go.disabled = false;
      });
    }

    /* ---- wiring ------------------------------------------------------- */

    if (open) open.addEventListener("click", function () { show("url"); url.focus(); });
    url.addEventListener("input", paintUrl);
    url.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (!check.disabled) runCheck(); }
    });
    check.addEventListener("click", runCheck);
    email.addEventListener("input", paintEmail);
    email.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (!go.disabled) submit(); }
    });
    if (company) company.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (!go.disabled) submit(); }
    });
    go.addEventListener("click", submit);
    if (again) again.addEventListener("click", function () {
      url.value = ""; email.value = ""; if (company) company.value = "";
      resolved = "";
      paintUrl(); paintEmail();
      show(open ? "shut" : "url");
    });
    wireChange();

    paintUrl();
    paintEmail();
    show(open ? "shut" : "url");
  }

  function boot() {
    var panels = document.querySelectorAll("[data-snapshot]");
    for (var i = 0; i < panels.length; i++) init(panels[i]);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else { boot(); }
})();
