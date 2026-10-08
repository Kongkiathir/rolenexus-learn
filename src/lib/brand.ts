// Single source of truth for university identity. Logo files are the official ones from
// https://rmutsb.ac.th/en/content/20 (downloaded, served from project assets — never redrawn or recoloured).
import emblem from "@/assets/brand/rus-emblem-en.png.asset.json";
import wordmark from "@/assets/brand/rus-wordmark.png.asset.json";

export const BRAND = {
  nameTh: "มหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ",
  nameEn: "Rajamangala University of Technology Suvarnabhumi",
  shortTh: "มทร.สุวรรณภูมิ",
  shortEn: "RUS",
  website: "https://rmutsb.ac.th/",
  system: "RUS-EdX",
  systemTh: "ระบบการเรียนรู้ออนไลน์",
  emblemUrl: emblem.url,
  emblemAlt: "ตราสัญลักษณ์มหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ",
  wordmarkUrl: wordmark.url,
  wordmarkAlt: "โลโก้ RUS มหาวิทยาลัยเทคโนโลยีราชมงคลสุวรรณภูมิ",
  logoSource: "https://rmutsb.ac.th/en/content/20",
  /** UI proposal colours (not official identity codes). */
  gold: "#D4A017",
  ink: "#1F2937",
} as const;
