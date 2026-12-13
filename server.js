import express from "express";
import bodyParser from "body-parser";
import nodemailer from "nodemailer";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// One address for Google: https://ngdev.org (no www, no http). Other hosts (e.g. metro.ngdev.org) are left alone.
const MAIN_HOST = "ngdev.org";
const hostOf = req => String(req.headers.host || "").toLowerCase().split(":")[0];
app.use((req, res, next) => {
  const host = hostOf(req);
  const insecure = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "http";
  if (host === "www." + MAIN_HOST || (host === MAIN_HOST && insecure)) {
    return res.redirect(301, "https://" + MAIN_HOST + req.originalUrl);
  }
  next();
});

// The app runs straight from the Git folder, so only the website itself is public:
// no source files, package files, build tools, dependencies or dotfiles.
const PRIVATE = /^\/(?:server\.js|package(?:-lock)?\.json|tools(?:\/|$)|node_modules(?:\/|$)|\.)/i;
app.use((req, res, next) => (PRIVATE.test(req.path) ? res.status(404).end() : next()));

// Static files — served from repo root (no /public subfolder)
app.use(express.static(path.join(__dirname), { dotfiles: "deny" }));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

// POST /send-email
app.post("/send-email", async (req, res) => {
  const { name, email, message } = req.body;

  if (!name || !email || !message) {
    return res.status(400).json({ ok: false, error: "Missing fields" });
  }

  const transporter = nodemailer.createTransport({
    host: "mail.ngdev.org",
    port: 465,
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    // never leave the visitor waiting on "Sending..." if the mail server is slow
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  const mailOptions = {
    // send from our own mailbox (the mail server rejects other senders); replies go to the visitor
    from: `"ngdev.org contact form" <${process.env.SMTP_USER}>`,
    replyTo: email,
    to: process.env.SMTP_USER,
    subject: `New message from ${String(name).slice(0, 80)} (ngdev.org)`,
    text: `Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`,
  };

  try {
    await transporter.sendMail(mailOptions);
    res.json({ ok: true });
  } catch (error) {
    console.error("Error sending email:", error);
    res.status(500).json({ ok: false, error: "Failed to send" });
  }
});

// The contact form only POSTs here; anyone opening it in a browser goes to the home page.
app.get("/send-email", (req, res) => res.redirect(301, "/"));

// Unknown pages: on ngdev.org send visitors (and Google) to the real page instead of a copy of it,
// keeping any query string such as ?utm_source=chatgpt.com. Other hosts keep the old behaviour.
app.get("/{*path}", (req, res) => {
  if (hostOf(req) === MAIN_HOST) {
    const q = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
    const home = /^\/fr(\/|$)/i.test(req.path) ? "/fr/" : "/";
    return res.redirect(301, home + q);
  }
  res.sendFile(path.join(__dirname, "index.html"));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
