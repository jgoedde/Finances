# Brand logos come from logo.dev, live on disk, and are matched per user with a double opt-in

A transaction can show the logo of its counterparty's brand instead of the category icon. Finding a brand means sending the counterparty name to a third party (logo.dev), and a name like "Max Mustermann" is private, so in the spirit of ADR 0004 the feature needs three things: the operator sets the logo.dev keys, an admin enables it for the instance, and each user opts in. The server calls logo.dev on the user's behalf so the secret key and the user's IP stay hidden. Which brand a counterparty belongs to, or that it has none, is the user's own data in SQLite and is never shared with other users, even though shared confirmations would improve matches for everyone.

## Considered Options

- **Browser calls logo.dev directly with the publishable key**: no server work, but logo.dev would see every user's counterparty names and IP, and nothing would be cached.
- **Logos and search results cached in SQLite**: they would be part of the `backup` snapshot, but they are third-party data that can be fetched again, not user data, and they would grow the database and every backup. Instead they are files in `LOGO_DIR` (search results as JSON, images as files) behind an in-memory cache, so a restart costs no API request. `backup` stays a database snapshot and leaves them out.
- **Instance-wide matches** (one user's confirmation counts for all): rejected for now, since the glossary promises that a user's financial data is never shared. The data model keeps the door open.

## Consequences

- Lookups happen only when a transaction is saved or when a user opts in (backfill), never when a list is shown; showing a logo reads the user's match and a file.
- A restored backup without `LOGO_DIR` keeps the matches; a missing logo is downloaded again when a user who matched that brand asks for it. The server downloads logos through logo.dev's API (`/v2/brands/logo` with the secret key, 2 credits per logo), never from the logo CDN, which logo.dev's fair use reserves for browsers; a used-up rate limit or credit balance means "not now", never a failed request. Logos of brands nobody matched are never fetched, so the instance is no open logo proxy.
- Turning the feature off (operator, admin or user) hides logos and stops lookups but keeps the matches.

## Amendments (2026-11-28, after checking the logo.dev docs)

- **Brands are keyed by domain.** Search results carry only a name, a domain and a CDN logo URL; a brand id exists only on the brand endpoints, which cost 5 credits each. A match stores the domain (and the name).
- **The server never fetches from the logo CDN (`img.logo.dev`).** logo.dev's fair use forbids building a copy from the CDN or proxying it. The server downloads the logos it stores through the API (`GET /v2/brands/logo?domain=…` with the secret key, which returns a signed download URL for about a day, at 256 px webp). Storing logos fetched this way permanently is allowed. The publishable key is used only in the browser.
- **Candidate logos load straight from the CDN in the browser.** The server builds the CDN URLs (with the publishable key) into the lookup's candidates; only matched logos are served by our API from `LOGO_DIR`.
- **A logo download costs 2 credits** (the free plan has 500 a month, so about 250 logos), a search about 1 credit per 1,000. Logos are therefore downloaded lazily on the first request to the logo endpoint, never during the backfill, and a `402 insufficient_credits` is treated like a `429`: "not now", never a failed user request.
- **Limiter:** at most 5 concurrent requests and 100 brand-API requests a minute; no CDN limit, since the server never calls the CDN.
- **Credits:** "Logos provided by Logo.dev" links to https://logo.dev in the brand dialog and the settings. There is no public page.
