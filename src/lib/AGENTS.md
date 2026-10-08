## Certificate rendering
- Certificate PDFs render in the browser from the stored record (template snapshot, so template edits never alter issued ones); embed the Thai font with subset mode, which is required so GSUB mark variants get widths; signature images are pictures only (`pdf_signing` adapter disabled). Why: record is the source of truth; correct Thai spacing; honest signing status.
