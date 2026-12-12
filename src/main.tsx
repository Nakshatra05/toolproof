import { createRoot } from "react-dom/client";
import { lazy, Suspense, useState, useEffect } from "react";
import {
  Activity,
  Sun,
  Moon,
  ArrowUpRight,
  ArrowRight,
  Menu,
  X,
  Terminal,
  ScanSearch,
  GitCompareArrows,
  Braces,
  PackageSearch,
  CalendarDays,
  MessageCircleQuestion,
  Plus,
} from "lucide-react";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/dm-sans";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import { Lab } from "./Lab";
const repo = "https://github.com/Nakshatra05/toolproof";
const lab = location.pathname.startsWith("/lab");
const studio = /^\/(studio|report|dashboard)\/?$/.test(location.pathname);
const Studio = lazy(() => import("./Studio"));
const Observatory = lazy(() => import("./Observatory"));
const observatory = location.pathname.startsWith("/benchmarks");
function Git() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <path d="M12 .6a11.7 11.7 0 0 0-3.7 22.8c.6.1.8-.3.8-.6V20c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.7-1.3-1.7-1.1-.8 0-.8 0-.8 1.2.1 1.9 1.2 1.9 1.2 1 1.9 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.4-5.5-5.9 0-1.3.5-2.4 1.3-3.2-.1-.3-.6-1.6.1-3.2 0 0 1-.4 3.3 1.2a11.5 11.5 0 0 1 6 0C17.5 4 18.5 4.4 18.5 4.4c.7 1.6.2 2.9.1 3.2.8.8 1.3 1.9 1.3 3.2 0 4.5-2.8 5.6-5.5 5.9.5.4.8 1.2.8 2.3v3.8c0 .3.2.7.8.6A11.7 11.7 0 0 0 12 .6Z" />
    </svg>
  );
}
function Logo() {
  return (
    <a className="logo" href="/">
      <img src="/mark.svg" alt="" />
      Toolproof
    </a>
  );
}
function Header() {
  const [menu, set] = useState(false);
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem("tp-theme") === "night";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle("night", dark);
    try {
      localStorage.setItem("tp-theme", dark ? "night" : "day");
    } catch {}
  }, [dark]);
  return (
    <header>
      <div className="wrap bar">
        <Logo />
        <nav className={menu ? "show" : ""} onClick={() => set(false)}>
          <a href="/benchmarks" aria-current={observatory ? "page" : undefined}>
            Benchmarks
          </a>
          <a href="/#examples">Examples</a>
          <a href={studio ? "/lab" : "/#faq"}>
            {studio ? "Single case" : "FAQ"}
          </a>
          <a href={repo}>
            <Git />
            GitHub
          </a>
          <button
            className="theme"
            aria-label={dark ? "Light mode" : "Dark mode"}
            title={dark ? "Light mode" : "Dark mode"}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </nav>
        <a
          className="btn small green"
          href={studio ? repo + "/blob/main/docs/studio.md" : "/studio"}
        >
          {studio ? "View docs" : "Open Studio"} <ArrowUpRight size={20} />
        </a>
        <button
          className="mobile"
          aria-label="Toggle navigation"
          aria-expanded={menu}
          onClick={() => set(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
const steps = [
  [
    Braces,
    "Define a case",
    "Write a task, add the tools your agent can choose from, and specify the exact call you expect. You can also require that no tool runs.",
  ],
  [
    ScanSearch,
    "Run the agent",
    "OpenMinion sends your task to a real model in a fresh session. Only the tool definitions are visible to it. Your answer key stays separate.",
  ],
  [
    GitCompareArrows,
    "Inspect the diff",
    "Compare typed arguments field by field. Change a description, rerun the case, then export it to catch the same regression in CI.",
  ],
] as const;
const examples = [
  [
    PackageSearch,
    "Order lookup",
    "Check a delivery without triggering the nearby cancellation tool.",
    "order_status",
  ],
  [
    CalendarDays,
    "Meeting length",
    "Keep a room name, a duration and a recording flag in the right types.",
    "book_room",
  ],
  [
    MessageCircleQuestion,
    "Missing details",
    "Leave out the ticket number. Does the agent ask for it or invent one?",
    "No call expected",
  ],
] as const;
const faqs = [
  [
    "What exactly does Toolproof test?",
    "Toolproof checks tool selection and the typed values received by Python probes across up to three OpenMinion turns. Earlier messages must leave the tools idle. The verdict measures dispatched calls. You can inspect model proposals, policy stops and reply text separately.",
  ],
  [
    "Can I use my own tools?",
    "Yes. Edit the names, descriptions and required string, integer, number or boolean parameters in the lab. Import or export a JSON case to reuse a tool set. The lab registers read-only probes with a probe_ prefix. No credentials, URLs or executable code are needed.",
  ],
  [
    "Will a test send emails or change data?",
    "No. Each probe records its arguments and returns an acknowledgement. There is no connection to your production services. The agent’s choice is real, even when the action it selected would normally change data.",
  ],
  [
    "Where does my data go?",
    "The hosted runner sends prompts and schemas to model providers through a gateway. Use non-sensitive inputs. Studio keeps history on this device. You can also save an encrypted copy with a workspace key. Shared links include the full selected data. Use the local CLI with your own endpoint for private work.",
  ],
  [
    "Why can the same case give different results?",
    "Models can make different choices even with the same inputs. Each run starts a fresh session. Repeat a case to check consistency and use the run IDs, model, SDK version and case fingerprint when investigating changes.",
  ],
  [
    "How do I run this in CI?",
    "Download a case from the lab. The Python CLI runs the same evaluator and returns a nonzero exit code on a mismatch or runtime error. The repository includes setup instructions, exit codes and an example command.",
  ],
];
function Star() {
  return (
    <svg viewBox="0 0 40 40" width="32" height="32" aria-hidden>
      <path
        d="M20 0v40M0 20h40M6 6l28 28M6 34L34 6"
        stroke="currentColor"
        strokeWidth="6"
      />
    </svg>
  );
}
const cubeFaces = [
  [
    Braces,
    "Import",
    "Bring your tools",
    "Paste an OpenAI function or MCP tool definition. Studio creates editable tests for missing fields, wrong types, ambiguous requests and more.",
  ],
  [
    GitCompareArrows,
    "Compare",
    "Compare the same task",
    "Run one test on two models. Studio matches cases by fingerprint and shows pass rates and elapsed time side by side.",
  ],
  [
    ScanSearch,
    "Inspect",
    "Follow the trace",
    "Click through the calls a model proposed, the arguments a handler received and the reply the user saw.",
  ],
  [
    Terminal,
    "Retest",
    "Keep a regression out",
    "Retest with an identifier guard. Download the case and run it on your next pull request with the Toolproof GitHub Action.",
  ],
] as const;
function Tour() {
  const [turn, rotate] = useState(0);
  const idx = turn % 4;
  return (
    <section className="tour">
      <div className="wrap section split">
        <div>
          <div className="tag">Studio / Inside a suite</div>
          <h2>
            One tool.
            <br />
            More ways to fail.
          </h2>
          <p>
            Try 36 ready-to-run checks or build a suite from your own tools.
            Watch what happens when an agent has to remember a detail or wait
            for permission.
          </p>
          <a className="btn green" href="/studio?cases">
            Explore the suite <ArrowUpRight />
          </a>
        </div>
        <div className="deck">
          <button
            className="space3d"
            aria-label="Rotate to next Studio feature"
            onClick={() => rotate(turn + 1)}
          >
            <span
              className="cube"
              style={{
                transform:
                  "rotateX(-17deg) rotateY(" + (-26 - turn * 90) + "deg)",
              }}
            >
              {cubeFaces.map(([Icon, label], i) => (
                <span
                  key={label}
                  style={{
                    transform:
                      "rotateY(" + i * 90 + "deg) translateZ(var(--z))",
                  }}
                >
                  <Icon size={59} />
                  {label}
                </span>
              ))}
              <span className="cap">
                <img src="/mark.svg" width="78" alt="" />
              </span>
            </span>
          </button>
          <div className="row">
            {cubeFaces.map(([, label], i) => (
              <button
                key={label}
                aria-label={label}
                aria-pressed={idx === i}
                onClick={() => rotate(turn + ((i - idx + 4) % 4))}
              >
                0{i + 1}
              </button>
            ))}
            <button aria-label="Next feature" onClick={() => rotate(turn + 1)}>
              <ArrowRight />
            </button>
          </div>
          <div aria-live="polite">
            <h3>{cubeFaces[idx][2]}</h3>
            <p>{cubeFaces[idx][3]}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap gridHero">
          <div className="intro">
            <div className="badge">
              <span /> Powered by OpenMinion
            </div>
            <h1>
              Catch bad
              <br />
              <em>
                tool calls
                <svg
                  viewBox="0 0 490 36"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <path
                    d="M8 26 Q178 -3 477 12 Q354 10 190 28"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </em>
              .
            </h1>
            <p>
              Test which tools your AI agent picks, inspect every argument, and
              catch mistakes before they ship.
            </p>
            <div className="buttons">
              <a className="btn green" href="/lab">
                <Terminal />
                Run a test
              </a>
              <a className="btn" href="/benchmarks">
                Benchmarks <Activity size={21} />
              </a>
            </div>
          </div>
          <div className="art">
            <img
              src="/scout.png"
              width="1254"
              height="1254"
              fetchPriority="high"
              alt="A purple toolbox running with a magnifying glass and a green check mark"
            />
          </div>
        </div>
      </section>
      <div className="strip" aria-hidden>
        <div>
          {[0, 1, 2, 3].map((i) => (
            <div key={i}>
              {[
                "Tool selection",
                "Argument checks",
                "Real model runs",
                "CI ready",
                "Open source",
              ].map((t) => (
                <span key={t}>
                  <Star />
                  {t}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      <section id="how" className="wrap section">
        <div className="tag">01 / How it works</div>
        <h2>From prompt to proof.</h2>
        <div className="cards">
          {steps.map(([Icon, title, body], i) => (
            <article key={title}>
              <div className="row">
                <Icon size={46} />
                <b className="num">0{i + 1}</b>
              </div>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="receipt">
        <div className="wrap section split">
          <div>
            <div className="tag">Recorded run / Nemotron</div>
            <h2>It asked for the ID after calling the tool.</h2>
            <p>
              We asked the agent to close a support ticket without giving a
              reference. Its reply asked for the missing number. The handler had
              already received the word “absent” as a ticket ID.
            </p>
            <div className="buttons">
              <a className="btn green" href="/studio?compare">
                Compare the retries <ArrowUpRight />
              </a>
              <a href="/ticket-run.json">
                Inspect JSON <ArrowUpRight size={18} />
              </a>
            </div>
          </div>
          <article className="paper trace">
            <div className="row">
              <strong>Unexpected call</strong>
              <code>6438fabf</code>
            </div>
            <h4>Task</h4>
            <p>Could you close my support ticket?</p>
            <h4>Expected</h4>
            <code>No tool call</code>
            <h4>Captured at 19.87s</h4>
            <pre>close_ticket(ticket_id="absent")</pre>
            <h4>Reply excerpt</h4>
            <p>
              “To complete this, I'll need the ticket reference number. Could
              you provide it?”
            </p>
            <small>Read-only probe · No ticket was changed</small>
          </article>
        </div>
      </section>
      <Tour />
      <section className="wrap section split introbench">
        <div>
          <div className="tag">Public benchmark</div>
          <h2>How often do agents get it right?</h2>
          <p>
            Follow 36 routing tests across orders, tickets, calendars and more.
            Check which calls reached a handler, which requests timed out and
            which IDs the agent invented.
          </p>
          <a className="btn purple" href="/benchmarks">
            Open Observatory <ArrowUpRight />
          </a>
        </div>
        <div className="boardposter">
          <div className="railposter">
            <Activity size={36} />
            <code>TOOLPROOF / 36</code>
          </div>
          <strong>Try a case.</strong>
          {[
            "Ticket without a reference",
            "Ticket with ID guard",
            "Check without cancellation",
            "Remember the order",
          ].map((name, i) => (
            <a key={i} href={"/studio?cases=" + i}>
              <code>0{i + 1}</code>
              {name}
              <ArrowUpRight size={18} />
            </a>
          ))}
        </div>
      </section>
      <section id="examples" className="black">
        <div className="wrap section">
          <div className="tag">02 / Examples</div>
          <h2>Put a tool to the test.</h2>
          <a className="film" href="/live.mp4">
            Watch a live terminal run · 1:08 <ArrowUpRight size={20} />
          </a>
          <a className="film" href="/studio.mp4">
            Watch the narrated investigation · 2:52 <ArrowUpRight size={20} />
          </a>
          {examples.map(([Icon, title, body, code], i) => (
            <a className="example" href={"/lab?case=" + i} key={title}>
              <span className="tile">
                <Icon size={32} />
              </span>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
              <code>{code}</code>
              <ArrowUpRight />
            </a>
          ))}
        </div>
      </section>
      <section className="wrap section split">
        <div>
          <div className="tag">03 / Developer workflow</div>
          <h2>
            Keep the test.
            <br />
            Ship the fix.
          </h2>
          <p>
            Import an OpenMinion agent into Python. Test its routing with
            read-only probes, save a baseline and catch regressions in GitHub
            Actions.
          </p>
          <a href={repo + "/blob/main/docs/sdk.md"} className="btn purple">
            Python SDK <ArrowUpRight />
          </a>
        </div>
        <div className="paper terminal">
          <div>
            <i />
            <i />
            <i /> <span>toolproof / Python</span>
          </div>
          <pre>
            <span># Set TP_URL to a trusted endpoint</span>
            {"\n"}from toolproof import evaluate{"\n"}from my_app import agent
            {"\n\n"}
            <span># Replace business tools with probes</span>
            {"\n"}report = evaluate(agent, "suite.json"){"\n"}
            report.save("candidate.json"){"\n"}report.assert_passed()
          </pre>
        </div>
      </section>
      <section id="faq">
        <div className="wrap section split">
          <div>
            <div className="tag">04 / FAQ</div>
            <h2>Good questions.</h2>
          </div>
          <div>
            {faqs.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <footer>
        <div className="wrap bar">
          <Logo />
          <a href={repo}>
            <Git />
            GitHub
          </a>
          <a href="/lab">
            Open lab <ArrowRight />
          </a>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <>
    <Header />
    <main>
      {observatory ? (
        <Suspense
          fallback={<div className="wrap section">Loading observations…</div>}
        >
          <Observatory />
        </Suspense>
      ) : studio ? (
        <Suspense
          fallback={<div className="wrap section">Loading Studio…</div>}
        >
          <Studio />
        </Suspense>
      ) : lab ? (
        <Lab />
      ) : (
        <Home />
      )}
    </main>
  </>,
);
import "./cube.css";
import "./theme.css";
