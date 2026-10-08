export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="th">
  <head>
    <meta charset="utf-8" />
    <title>เกิดข้อผิดพลาด — RUS-EdX มทร.สุวรรณภูมิ</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 16px/1.65 Sarabun, "Noto Sans Thai", system-ui, sans-serif; background: #F8F9FB; color: #1F2937; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 28rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
      p { color: #4b5563; margin: 0 0 1.5rem; }
      .actions { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.5rem 1rem; border-radius: 0.375rem; font: inherit; cursor: pointer; text-decoration: none; border: 1px solid transparent; }
      .primary { background: #D4A017; color: #1F2937; font-weight: 600; }
      .secondary { background: #fff; color: #1F2937; border-color: #D4A017; }
    </style>
  </head>
  <body>
    <div class="card">
      <p style="margin:0 0 .25rem;font-weight:700">มหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ</p>
      <p style="margin:0 0 1.25rem;font-size:13px">RUS-EdX</p>
      <h1>ไม่สามารถโหลดหน้านี้ได้ (500)</h1>
      <p>ระบบขัดข้องชั่วคราว โปรดลองใหม่อีกครั้ง / Something went wrong on our end.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">ลองใหม่</button>
        <a class="secondary" href="/">กลับหน้าแรก</a>
      </div>
    </div>
  </body>
</html>`;
}
