import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import "./Landing.css";

const TRUST_BADGES = [
  {
    icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
    label: "Verified Inventory", sub: "100% Authentic",
  },
  {
    icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>,
    label: "Global Network", sub: "Trusted Dealers",
  },
  {
    icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
    label: "Secure Transactions", sub: "Protected Deals",
  },
  {
    icon: <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>,
    label: "Fast Worldwide Shipping", sub: "Insured Delivery",
  },
];

const SERVICES = [
  { n: "01", title: "Watches", text: "Pre-owned timepieces from the leading Swiss and independent houses, checked and documented." },
  { n: "02", title: "Bags & jewelry", text: "Iconic handbags and fine jewelry, with condition and accessories stated clearly on every piece." },
  { n: "03", title: "Sourcing on request", text: "Looking for a specific reference? Tell us. Our network finds it, often before it hits the market." },
  { n: "04", title: "Consignment & trade", text: "Sell or consign through us, or join as a dealer partner with your own listings in the Vault." },
];

const REGIONS = ["Europe", "Hong Kong", "USA"];

const EMPTY = { name: "", email: "", phone: "", country: "", client_type: "Private collector", interest: "Watches", message: "", website: "" };

export default function Landing() {
  const [form, setForm] = useState(EMPTY);
  const [status, setStatus] = useState("idle"); // idle | sending | sent | error

  useEffect(() => {
    document.title = "Brandville Vault — Private Access";
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", "Brandville Vault is our private catalog of authenticated watches, bags and jewelry. Access is reserved for verified collectors, dealers and partners.");
  }, []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    if (form.website) return; // honeypot
    setStatus("sending");
    const { website, ...payload } = form;
    const { error } = await supabase.from("access_requests").insert({
      ...payload,
      source: window.location.hostname,
    });
    if (!error) {
      fetch(`${process.env.REACT_APP_SUPABASE_URL}/functions/v1/notify-access-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.REACT_APP_SUPABASE_ANON_KEY}` },
        body: JSON.stringify(payload),
      }).catch(() => {})
    }
    setStatus(error ? "error" : "sent");
  }

  return (
    <div className="bv">
      {/* Header */}
      <header className="bv-wrap bv-header">
        <div className="bv-logo">
          <span className="bv-serif bv-logo-main">Brandville</span>
          <span className="bv-serif bv-logo-vault">Vault</span>
        </div>
        <nav className="bv-nav">
          <a href="#about">About</a>
          <a href="#services">What we do</a>
          <a href="#access">Request access</a>
        </nav>
        <div className="bv-nav-actions">
          <a href="/login" className="bv-nav-login">Login</a>
          <a href="#access" className="bv-btn bv-btn-sm">Request access</a>
        </div>
      </header>

      {/* Hero */}
      <section className="bv-hero bv-divider">
        <div className="bv-wrap bv-hero-inner">
          <div className="bv-hero-left">
            <span className="bv-eyebrow">PRIVATE CATALOG · BY INVITATION</span>
            <h1 className="bv-serif bv-h1">Rare pieces.<br />Private access.</h1>
            <p className="bv-lead">
              Brandville Vault is our private catalog of authenticated watches, bags and jewelry.
              Access is reserved for verified collectors, dealers and partners.
            </p>
            <div className="bv-actions">
              <a href="#access" className="bv-btn">Request catalog access</a>
              <a href="#about" className="bv-link">Learn about us →</a>
            </div>
            <div className="bv-badges">
              {TRUST_BADGES.map((b) => (
                <div key={b.label} className="bv-badge">
                  <div className="bv-badge-icon">{b.icon}</div>
                  <div>
                    <div className="bv-badge-label">{b.label}</div>
                    <div className="bv-badge-sub">{b.sub}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="bv-hero-right">
            <img
              src={`${process.env.PUBLIC_URL}/hero-watch.jpg`}
              alt=""
              className="bv-hero-img"
            />
          </div>
        </div>
      </section>

      {/* About */}
      <section id="about" className="bv-wrap bv-section bv-split bv-divider">
        <div className="bv-col-left">
          <span className="bv-eyebrow">WHO WE ARE</span>
          <h2 className="bv-serif bv-h2">A trusted house for pre-owned luxury.</h2>
        </div>
        <div className="bv-col-right bv-body">
          <p>
            Brandville is a luxury resale and consignment business operating across Europe, Hong Kong
            and the USA. We source, authenticate and place fine timepieces and luxury goods for private
            clients and trade partners.
          </p>
          <p>
            The Vault is where our full inventory lives, including pieces that never reach public
            channels. We keep it private to protect our clients, our sources and the discretion
            high-value trades require.
          </p>
          <div className="bv-tags">
            {REGIONS.map((r) => <span key={r} className="bv-tag">{r}</span>)}
          </div>
        </div>
      </section>

      {/* What we do */}
      <section id="services" className="bv-section bv-section-soft bv-divider">
        <div className="bv-wrap">
          <div className="bv-heading">
            <span className="bv-eyebrow">WHAT WE DO</span>
            <h2 className="bv-serif bv-h2">From sourcing to delivery.</h2>
          </div>
          <div className="bv-grid">
            {SERVICES.map((s) => (
              <div key={s.n} className="bv-card">
                <span className="bv-serif bv-num">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Request access */}
      <section id="access" className="bv-wrap bv-section bv-split">
        <div className="bv-col-left bv-access-intro">
          <span className="bv-eyebrow">REQUEST ACCESS</span>
          <h2 className="bv-serif bv-h2">View the full catalog.</h2>
          <p className="bv-body">
            Tell us a little about yourself. A member of our team reviews every request personally
            and will contact you with your access.
          </p>
          <ol className="bv-steps">
            <li><span className="bv-serif">i.</span>Submit your request</li>
            <li><span className="bv-serif">ii.</span>We verify and reach out, usually by WhatsApp or email</li>
            <li><span className="bv-serif">iii.</span>You receive your private login to the Vault</li>
          </ol>
        </div>

        <div className="bv-col-right bv-form-box">
          {status === "sent" ? (
            <div className="bv-thanks">
              <span className="bv-serif">Thank you.</span>
              <p>We've received your request. Our team will be in touch shortly with your access to the Vault.</p>
            </div>
          ) : (
            <form className="bv-form" onSubmit={onSubmit}>
              <label>Full name<input required value={form.name} onChange={set("name")} placeholder="Your name" /></label>
              <label>Email<input required type="email" value={form.email} onChange={set("email")} placeholder="you@example.com" /></label>
              <label>Phone / WhatsApp<input type="tel" value={form.phone} onChange={set("phone")} placeholder="+355 …" /></label>
              <label>Country<input value={form.country} onChange={set("country")} placeholder="Country" /></label>
              <label>I am a
                <select value={form.client_type} onChange={set("client_type")}>
                  <option>Private collector</option>
                  <option>Dealer / trade</option>
                  <option>Looking to sell or consign</option>
                </select>
              </label>
              <label>Interested in
                <select value={form.interest} onChange={set("interest")}>
                  <option>Watches</option>
                  <option>Bags</option>
                  <option>Jewelry</option>
                  <option>Everything</option>
                </select>
              </label>
              <label className="bv-full">Message (optional)
                <textarea rows={4} value={form.message} onChange={set("message")} placeholder="Specific pieces or references you're looking for" />
              </label>
              <input className="bv-hp" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} aria-hidden="true" />
              <div className="bv-full bv-form-foot">
                <span>
                  {status === "error"
                    ? "Something went wrong. Please try again or contact us on WhatsApp."
                    : "Your details stay private and are used only to review your request."}
                </span>
                <button type="submit" className="bv-btn" disabled={status === "sending"}>
                  {status === "sending" ? "Sending…" : "Request access"}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="bv-footer">
        <div className="bv-wrap bv-footer-inner">
          <span>© {new Date().getFullYear()} Brandville Vault · brandvillevault.com</span>
          <span>{REGIONS.join(" · ")}</span>
        </div>
      </footer>
    </div>
  );
}
