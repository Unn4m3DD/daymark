import { Logo, Theme } from "../brand";
import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { ArrowRight, KeyRound, Eye, EyeOff, Sun, Moon } from "lucide-react";
export const Route = createFileRoute("/")({ component: Login });
function Login() {
  const [id, set] = useState(""),
    [show, toggle] = useState(false);
  useEffect(() => {
    if (localStorage.daymark)
      location.replace("/u/" + localStorage.daymark + "/today");
  }, []);
  return (
    <main className="login">
      <header>
        <Logo />
        <Theme />
      </header>
      <article>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            location.assign("/u/" + id.toLowerCase() + "/today");
          }}
        >
          <h1>Welcome to Daymark</h1>
          <p>Plan your week. See where your time goes.</p>
          <label htmlFor="key">Your private ID</label>
          <div className="password">
            <KeyRound />
            <input
              id="key"
              name="password"
              type={show ? "text" : "password"}
              required
              pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}"
              title="Enter your UUIDv4"
              placeholder="Enter your UUID"
              value={id}
              onChange={(e) => set(e.target.value.trim())}
              autoComplete="current-password"
            />
            <button
              type="button"
              aria-label="Show or hide ID"
              onClick={() => toggle(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </button>
          </div>
          <button className="blue">
            Sign In <ArrowRight />
          </button>
          <button
            type="button"
            className="outline"
            onClick={(e) => {
              const f = e.currentTarget.form!;
              set(crypto.randomUUID());
              sessionStorage.fresh = "1";
              setTimeout(() => f.requestSubmit(), 60);
            }}
          >
            Sign Up
          </button>
          <small>
            Signing up generates a private ID. Save it in your password manager.
            Anyone with your ID or planner URL can access your schedule.
          </small>
        </form>
        <div className="sample" aria-hidden="true">
          <div className="sampleHead">
            Wednesday <span>08:42</span>
          </div>
          {["07", "08", "09", "10", "11", "12"].map((h) => (
            <div key={h} className="rule">
              {h}:00
            </div>
          ))}
          <section className="example a">
            Morning walk <small>07:00 – 07:45</small>
          </section>
          <section className="example b">
            Design review <small>08:00 – 10:00</small>
            <span>1h 18m left</span>
          </section>
          <section className="example c">
            Coffee with Sam <small>10:15 – 11:15</small>
          </section>
          <section className="example d">Weekly planning</section>
          <i />
        </div>
      </article>
    </main>
  );
}
