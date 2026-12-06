# Rajamangala Open Learning

RUS-EdX
พัฒนาระบบ RUS-EdX สำหรับมหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ

เป็น Portal และส่วนต่อขยายสำหรับ Open edX

ก่อนแก้ไข ให้ตรวจโครงสร้างโปรเจกต์และ Backend ที่ใช้อยู่จริง

ใช้ฐานข้อมูลถาวร Authentication และสิทธิ์ที่ตรวจฝั่ง Server

ห้ามใช้เพียง localStorage หรือการซ่อนปุ่มเป็นกลไกความปลอดภัย

รองรับ Admin, Instructor, Learner และ Observer

เพิ่มขอบเขตสิทธิ์ตามคณะและรายวิชา โดย Observer อ่านได้เฉพาะข้อมูลที่ได้รับสิทธิ์

ใช้ภาษาไทยเป็นหลัก รองรับภาษาอังกฤษ และหน้าจอ Desktop/Tablet/Mobile

ทุกโมดูลต้องมี:

1. Database schema และ migration

2. Server-side authorization หรือ RLS ที่เหมาะสม

3. หน้าจอและกระบวนการที่บันทึกข้อมูลจริง

4. Validation, loading, empty และ error states

5. Audit log สำหรับการเปลี่ยนข้อมูลสำคัญ

6. ข้อมูลทดสอบแยกจากข้อมูลใช้งาน

7. การทดสอบ happy path, invalid input และ unauthorized access

กำหนด Integration Adapter สำหรับ Open edX ทะเบียน Payment Email LINE และ AI

แยกสถานะ DEMO, SANDBOX, CONNECTED และ VERIFIED ให้ชัด

ข้อมูลจำลองต้องติดป้าย DEMO และห้ามรายงานว่าเชื่อมระบบจริงแล้ว

ห้ามเก็บ API secret ใน Frontend และห้ามสร้างตัวเลขผลทดสอบสมมติ

ก่อนเริ่มแต่ละโมดูล ให้สรุป TOR ที่ครอบคลุมและ dependency

หลังทำเสร็จ ให้รายงานสิ่งที่ทำงานจริง ผลทดสอบ และส่วนที่ยังรอระบบภายนอก

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://rolenexus-learn.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/f447c8cf-8fce-40cd-9265-0d1b23684fb3).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
