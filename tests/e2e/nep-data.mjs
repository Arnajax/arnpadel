// Vaste testgegevens voor de boekingstest (gedeeld door nep-vps.mjs en boeken.spec.mjs).
export const NEP_VPS = "https://nep-vps.invalid";

// Beschikbaarheid over drie dagen en één verstreken tijd uit een oude agenda.
const d = new Date();
d.setDate(d.getDate() + 3);
const datum = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const NEP_SLOTS = [
  { id: 90001, datum, tijd: "10:00", duur: 60, max_spelers: 4, trainer_id: "arn", trainer_name: "Arn Braunschweiger" },
  { id: 90002, datum, tijd: "11:00", duur: 60, max_spelers: 2, trainer_id: "arn", trainer_name: "Arn Braunschweiger" },
  { id: 90003, datum, tijd: "10:00", duur: 60, max_spelers: 4, trainer_id: "wessel", trainer_name: "Wessel Molenkamp" },
  { id: 90004, datum: "2020-05-01", tijd: "14:00", duur: 60, max_spelers: 4, trainer_id: "arn" },
];

// Toernooi-opslag van de proefserver: een map op schijf.
export const TOERNOOI_MAP = "test-results/toernooi-opslag";
