# RUS-EdX Roadmap

## Module 1 — Identity & Access (done)
- [x] Sign up / sign in / email verification / password reset (real auth)
- [x] Profile page
- [x] MFA (TOTP), enforced server-side once enrolled
- [x] Roles: Admin, Instructor, Learner, Observer — scoped by faculty and course
- [x] Instructor own courses only; learner enrolled courses only; observer read-only
- [x] Signup approval: auto / manual review setting
- [ ] CAPTCHA enforcement — blocked: needs Turnstile site key + secret key
- [x] Suspend / restore / delete account with reason + audit log
- [x] Guest Preview: admin-set public content + session limits
- [x] Merge verified-owner guest history on sign-in (never other sessions)
- [ ] ThaID live login — blocked: needs DOPA approval + credentials (adapter ready, shown as DEMO)
- [x] Tests: cross-faculty user, cross-course instructor, observer direct write API

## Later modules
- [ ] Course catalog / Open edX adapter (needs Open edX URL + OAuth client)
- [ ] Registrar, Payment, Email, LINE, AI adapters (needs credentials)
- [ ] Reports / dashboards
