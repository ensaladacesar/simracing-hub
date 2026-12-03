# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Report them privately through GitHub: **Security → Report a vulnerability** on this repository (private vulnerability reporting).

Include what you found, how to reproduce it and its impact. You'll get an answer within a week. This is a hobby project maintained in spare time, so fixes may take a while; you'll be credited unless you prefer otherwise.

## Supported versions

Only the latest version on `main` receives fixes.

## Deployment model

simracing-hub is meant to run on a home network or behind a VPN such as Tailscale:

- The web app has accounts and session cookies, but the **UDP telemetry ports accept packets from anyone who can reach them**. Don't expose them to the Internet.
- For remote access, use a VPN or a tunnel with its own access control (for example, Cloudflare Tunnel with Access) instead of forwarding ports.
- Keep `.env` private: it holds the database password.

Reports about these known limits are still welcome if you see a practical attack.
