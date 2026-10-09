# Published OG inspector

Added `/og-check`, available from the signed-in navigation in Thai and English. The tool performs fresh reads of public, published project pages; it never forwards user credentials or reads unpublished preview HTML.

Displays document title/description, OG title/description/type/URL/image, canonical, Twitter card/image, requested/final URL, HTTP status, Bangkok check time and an image-based preview with real size and byte count.

Reports missing required fields, duplicate tags, non-HTTPS/relative images, mismatched self-reference URLs, unreachable images, image dimensions/size/format, missing X metadata and alt text, indexing restrictions, and retired platform/template names. Warnings and errors do not guarantee or deny platform rendering. The preview explicitly distinguishes itself from Facebook/LINE/LinkedIn/X/WhatsApp results and their caches.

Security: authenticated middleware; exact HTTPS hosts `rus-edx.site`, `www.rus-edx.site`, `rolenexus-learn.lovable.app`; no userinfo, ports or fragments; every redirect revalidated; at most 5 requests per resource, 12-second resource timeout, HTML 2 MiB and image 5 MiB limits; parse HTML without execution; no database writes or new permissions. External image hosts are deliberately not fetched or rendered, and reported as a limitation.

Verification on 2026-10-09 UTC:
- 15 inspector tests + 1 routing test passed.
- Signed-out access redirected to `/auth`; real committee-account sign-in opened the tool.
- Inspected `https://rus-edx.site/` via the UI, returned HTTP 200, real title/description and a 1200×630 JPEG preview (77 KiB).
- The currently published homepage still served the older university-emblem share image and lacked `og:url` and canonical; the tool correctly reported these rather than substituting draft metadata.
- `https://127.0.0.1/` rejected with an actionable message.
- No browser page errors. Evidence: `/tmp/browser/og-inspector/`.
- Latest automatic build passed.

The new tool and unpublished homepage changes require a future publish to reach the live website. No publish performed for this request.