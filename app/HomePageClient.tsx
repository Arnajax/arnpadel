"use client";

import Link from "next/link";
import { useState, useEffect, useEffectEvent, useLayoutEffect, useRef, useMemo } from "react";
import { DistortionWave } from "distortion-waves";
import { motion, AnimatePresence } from "framer-motion";
import { ThinkingOrb } from "thinking-orbs";
import TrainerShowcase from "./components/TrainerShowcase";
import TrainerPicker from "./components/TrainerPicker";
import FloatingBookCTA from "./components/FloatingBookCTA";
import Motion from "./components/Motion";
import InstallPrompt from "./components/InstallPrompt";
import { TRAINERS } from "./_lib/trainers";
import { BOEKING_ONZEKER, PRICE_FROM } from "./_lib/constants";
import { canonicalPhone, formatPhone, phoneError } from "./_lib/phone";
import { upcomingSlots } from "./_lib/availability";
import type { Slot } from "./_lib/slots";

interface FormData {
  name: string;
  phone: string;
  players: number;
}

type SlotId = string | number;

interface BookingResult {
  slot_id: SlotId;
  ok: boolean;
  error?: string;
  datum?: string;
  tijd?: string;
  prijs?: number;
}

const DAY_FULL_NL  = ["Zondag","Maandag","Dinsdag","Woensdag","Donderdag","Vrijdag","Zaterdag"];
const CAL_HEADERS  = ["Ma","Di","Wo","Do","Vr","Za","Zo"];
const MONTH_LONG_NL  = ["Januari","Februari","Maart","April","Mei","Juni","Juli","Augustus","September","Oktober","November","December"];
const MONTH_SHORT_NL = ["jan","feb","mrt","apr","mei","jun","jul","aug","sep","okt","nov","dec"];
// Kijkt na een onduidelijke uitkomst of de gekozen tijden nog vrij zijn. Een aanvraag haalt een tijd
// van de site zodra hij verwerkt is. Dat kan daarna nog een halve minuut wisselen (sheet-script), dus
// pas na 50 seconden vrij telt als niet doorgekomen. null = niet na te kijken.
async function tijdenNogVrij(slotIds: Slot["id"][]): Promise<boolean | null> {
  let vrij: boolean | null = null;
  for (const seconden of [5, 10, 15, 20]) {
    await new Promise(klaar => setTimeout(klaar, seconden * 1000));
    try {
      const res = await fetch("/api/slots", { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error();
      const { slots } = await res.json() as { slots: Slot[] };
      vrij = slotIds.every(id => slots.some(s => s.id === id));
    } catch {
      vrij = null;
    }
    if (vrij === false) return false;
  }
  return vrij;
}

class OnzekereBoeking extends Error {}

// De melding staat boven het formulier of de kalender: op een telefoon vaak buiten beeld.
const inBeeld = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: "smooth", block: "center" });

const CONTACT_STORAGE_KEY = "arnpadel-booking-contact";

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function parseDateLocal(key: string): Date {
  const [y,mo,d] = key.split("-").map(Number);
  return new Date(y, mo-1, d);
}
function slotDateKey(s: string): string { return s.slice(0,10); }
function getTime(slot: Slot): string { return slot.time ?? slot.date.split("T")[1]?.slice(0,5) ?? ""; }
function isPiekSlot(time: string, dateStr?: string): boolean {
  if (dateStr) {
    const wd = parseDateLocal(slotDateKey(dateStr)).getDay(); // 0=zo, 6=za
    if (wd === 0 || wd === 6) return true;                     // heel weekend = piek
  }
  const hour = parseInt(time.split(":")[0], 10);
  return !isNaN(hour) && hour >= 17;                           // doordeweeks vanaf 17:00 = piek
}
function getBaanhuur(time: string, dateStr?: string): number { return isPiekSlot(time, dateStr) ? 30 : 20; }
function getPrice(players: number, time: string, dateStr?: string): number {
  const lesprijs = players <= 2 ? 60 : 70;
  return lesprijs + getBaanhuur(time, dateStr);
}
function monOffset(d: Date): number { return (d.getDay()+6)%7; }

function ChevronLeft() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6"/>
    </svg>
  );
}
function ChevronRight() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6"/>
    </svg>
  );
}
function ChevronDown() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9"/>
    </svg>
  );
}
function CheckCircle() {
  return (
    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <polyline points="9 12 11 14 15 10"/>
    </svg>
  );
}

export default function HomePageClient() {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [schedule, setSchedule] = useState<"loading" | "ready" | "error">("loading");
  const [selectedTrainer, setSelectedTrainer] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlotIds, setSelectedSlotIds] = useState<Set<SlotId>>(() => new Set());
  const [chosenMonth, setChosenMonth] = useState<Date | null>(null);
  const [formData, setFormData] = useState<FormData>(() => {
    const empty = { name: "", phone: "", players: 2 };
    if (typeof window === "undefined") return empty;
    try {
      const saved = JSON.parse(window.localStorage.getItem(CONTACT_STORAGE_KEY) || "{}");
      return {
        name: typeof saved.name === "string" ? saved.name : "",
        phone: typeof saved.phone === "string" ? saved.phone : "",
        players: 2,
      };
    } catch {
      return empty;
    }
  });
  const [playersSelected, setPlayersSelected] = useState(false);
  // Telefoon is het enige kanaal waarop we de leerling kunnen bereiken — een typefout
  // betekent een les die niemand komt spelen. Live valideren + het genormaliseerde
  // nummer terugtonen, zodat de klant zijn eigen fout ziet vóór hij bevestigt.
  const phoneCanon = useMemo(() => canonicalPhone(formData.phone), [formData.phone]);
  const phoneIssue = useMemo(() => phoneError(formData.phone), [formData.phone]);
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] = useState<{
    name: string;
    players: number;
    bookedSlots: Slot[];
    failedSlots: { slot: Slot | null; error: string }[];
    total: number;
    trainerName: string;
  } | null>(null);
  const [error, setError]           = useState<string | null>(null);
  const [nakijken, setNakijken]     = useState(false);
  const [installPromptOpen, setInstallPromptOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const bookingRef = useRef<HTMLDivElement>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const formRef    = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  // De golf naar het successcherm (Arn, 19 nov 2026)
  const submitRef = useRef<HTMLButtonElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const [succesTop, setSuccesTop] = useState(0);
  const [golfRustig, setGolfRustig] = useState(false);
  const succesWas = useRef<number | null>(null);
  const hasScrolledToForm = useRef(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CONTACT_STORAGE_KEY,
        JSON.stringify({ name: formData.name, phone: formData.phone })
      );
    } catch {
      // Ignore storage failures.
    }
  }, [formData.name, formData.phone]);

  // Deep-link vanuit de rebook-landingspagina: ?trainer=<id> → trainer voorselecteren
  // (de bestaande selectedTrainer-effect scrollt dan vanzelf naar de kalender)
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("trainer");
    if (t && TRAINERS.some((x) => x.id === t && x.bookable)) {
      handleSelectTrainer(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Laat de homepage direct zien. Controleer het planbord pas bij de trainerkeuze
  // en houd de kalender actueel zolang de bezoeker hem bekijkt.
  const updateSchedule = useEffectEvent((next: Slot[] | null) => {
    if (submitting || successData) return;
    const available = (next ?? []).filter(s => s.trainer_id === selectedTrainer);
    setSlots(available);
    setSchedule(next ? "ready" : "error");
    const kept = available.filter(s => selectedSlotIds.has(s.id));
    if (selectedDate && !available.some(s => slotDateKey(s.date) === selectedDate)) {
      setSelectedDate(kept.length ? slotDateKey(kept[0].date) : null);
    }
    if (kept.length !== selectedSlotIds.size) {
      setSelectedSlotIds(new Set(kept.map(s => s.id)));
      setError(next ? "Een gekozen tijd is vervallen. Controleer je selectie." : null);
    }
  });

  useEffect(() => {
    if (!selectedTrainer || submitting || successData) return;
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch("/api/slots", { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!controller.signal.aborted) updateSchedule(upcomingSlots(data.slots));
      } catch {
        if (!controller.signal.aborted) updateSchedule(null);
      } finally {
        busy = false;
      }
    }
    if (schedule === "loading") void refresh();
    const timer = window.setInterval(refresh, 15 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [selectedTrainer, submitting, successData, schedule]);

  const firstMonth = useMemo(() => {
    const first = slots.map(s => slotDateKey(s.date)).sort()[0];
    return first ? parseDateLocal(first) : new Date();
  }, [slots]);
  const viewYear = (chosenMonth ?? firstMonth).getFullYear();
  const viewMonth = (chosenMonth ?? firstMonth).getMonth();

  // Auto-scroll naar kalender bij trainerselectie
  useEffect(() => {
    if (selectedTrainer !== null) {
      setTimeout(() => calendarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    }
  }, [selectedTrainer]);

  // Het successcherm bovenaan wat je ziet zetten, niet onder de balk bovenin, en nooit buiten
  // het vak (anders wordt het vak even hoger). Gemeten vóór het tekenen.
  useLayoutEffect(() => {
    if (!successData || golfRustig || !successRef.current || !layoutRef.current) return;
    const vak = layoutRef.current.getBoundingClientRect();
    const kop = document.querySelector("nav")?.getBoundingClientRect().bottom ?? 0;
    setSuccesTop(Math.max(0, Math.min(kop + 16 - vak.top, vak.height - successRef.current.offsetHeight)));
  }, [successData, golfRustig]);

  // Na de golf krimpt het vak tot alleen het successcherm: houd dat scherm op dezelfde
  // plek in beeld (anders blijft de scroll-offset op de Kobro-sectie hangen)
  useLayoutEffect(() => {
    if (!golfRustig || succesWas.current === null || !successRef.current) return;
    window.scrollBy({ top: successRef.current.getBoundingClientRect().top - succesWas.current, behavior: "instant" });
    succesWas.current = null;
  }, [golfRustig]);

  // Auto-scroll naar form alleen bij eerste slot in cart (niet bij elke toevoeging)
  useEffect(() => {
    if (selectedSlotIds.size === 0) {
      hasScrolledToForm.current = false;
      return;
    }
    if (!hasScrolledToForm.current) {
      hasScrolledToForm.current = true;
      setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
    }
  }, [selectedSlotIds]);

  const slotsByDate = useMemo(() => {
    const map = new Map<string, Slot[]>();
    for (const s of slots) {
      const k = slotDateKey(s.date);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(s);
    }
    return map;
  }, [slots]);

  // Slot-lookup voor cart-render
  const slotById = useMemo(() => {
    const map = new Map<SlotId, Slot>();
    for (const s of slots) map.set(s.id, s);
    return map;
  }, [slots]);

  // Count badges per kalenderdag: hoeveel slots staan in cart op die dag
  const selectedCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const id of selectedSlotIds) {
      const slot = slotById.get(id);
      if (!slot) continue;
      const k = slotDateKey(slot.date);
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    return map;
  }, [selectedSlotIds, slotById]);

  // Cart als gesorteerde lijst (datum oplopend, dan tijd)
  const cartSlots = useMemo(() => {
    const arr: Slot[] = [];
    for (const id of selectedSlotIds) {
      const slot = slotById.get(id);
      if (slot) arr.push(slot);
    }
    arr.sort((a, b) => a.date.localeCompare(b.date));
    return arr;
  }, [selectedSlotIds, slotById]);

  const maxPlayers = Math.min(4, ...cartSlots.map(s => s.maxPlayers));
  const tooManyPlayers = formData.players > maxPlayers;
  const totalPrice = cartSlots.reduce(
    (sum, s) => sum + getPrice(formData.players, getTime(s), s.date),
    0
  );

  const calCells = useMemo(() => {
    const daysInMonth = new Date(viewYear, viewMonth+1, 0).getDate();
    const offset = monOffset(new Date(viewYear, viewMonth, 1));
    const cells: (Date | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(viewYear, viewMonth, d));
    return cells;
  }, [viewYear, viewMonth]);

  const today = toDateKey(new Date());

  function prevMonth() { setChosenMonth(new Date(viewYear, viewMonth - 1, 1)); }
  function nextMonth() { setChosenMonth(new Date(viewYear, viewMonth + 1, 1)); }
  function handleSelectDate(key: string) {
    setSelectedDate(key);
    setError(null);
  }
  function handleToggleSlot(id: SlotId) {
    setSelectedSlotIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setError(null);
  }
  function handleRemoveFromCart(id: SlotId) {
    setSelectedSlotIds(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }
  function resetSelection() {
    // De gebruiker kan al verder klikken terwijl de bevestiging nog beweegt.
    const booked = new Set(successData?.bookedSlots.map(s => s.id));
    setChosenMonth(null);
    setSlots(current => upcomingSlots(current.filter(s => !booked.has(s.id))));
    setSelectedDate(null);
    setSelectedSlotIds(new Set());
    setError(null);
    setSuccessData(null);
    setGolfRustig(false);
    setSubmitting(false);
  }
  function handleSelectTrainer(trainerId: string) {
    if (submitting && !successData) return;
    resetSelection();
    setSchedule("loading");
    setSelectedTrainer(trainerId);
  }
  function handleBackToTrainers() {
    if (submitting && !successData) return;
    resetSelection();
    setSelectedTrainer(null);
    setTimeout(() => bookingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }
  function handleBookMore() {
    resetSelection();
    setTimeout(() => calendarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedSlotIds.size === 0) { setError("Selecteer eerst minstens één tijdslot."); return; }
    if (submitting || tooManyPlayers) return;
    if (upcomingSlots(cartSlots).length !== cartSlots.length) {
      setError("Een gekozen tijd is al voorbij. Haal die uit je selectie.");
      return;
    }
    const name = formData.name.trim();
    if (!name) { setError("Vul je naam in."); return; }
    if (!phoneCanon) { setError(phoneError(formData.phone) ?? "Vul je 06-nummer in."); return; }
    setSubmitting(true);
    setError(null);
    const slotIds = Array.from(selectedSlotIds);
    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone: phoneCanon,
          players: formData.players,
          slotIds,
          trainerId: selectedTrainer,
        }),
      }).catch(() => { throw new OnzekereBoeking(); });
      const payload = await res.json().catch(() => null) as
        | { success?: boolean; results?: BookingResult[]; message?: string; error?: string }
        | null;
      if (!payload || res.status >= 500) throw new OnzekereBoeking();
      if (!res.ok) {
        throw new Error(payload.error ?? payload.message ?? `Fout: ${res.status}`);
      }
      const results: BookingResult[] = payload.results ?? [];
      const bookedSlots: Slot[] = [];
      const failedSlots: { slot: Slot | null; error: string }[] = [];
      for (const r of results) {
        const slot = slotById.get(r.slot_id) ?? null;
        if (r.ok) {
          if (slot) bookedSlots.push(slot);
        } else {
          failedSlots.push({ slot, error: r.error ?? "Onbekende fout" });
        }
      }
      if (bookedSlots.length === 0) {
        if (failedSlots.length) {
          setSelectedSlotIds(new Set());
          setSchedule("loading");
        }
        throw new Error(payload.message ?? "Geen van de slots kon worden geboekt — ze zijn waarschijnlijk net vergeven.");
      }
      const trainer = TRAINERS.find(t => t.id === selectedTrainer) ?? TRAINERS[0];
      setSuccessData({
        name: formData.name,
        players: formData.players,
        bookedSlots,
        failedSlots,
        total: bookedSlots.reduce((sum, s) => sum + getPrice(formData.players, getTime(s), s.date), 0),
        trainerName: trainer.name,
      });
      // De knop blijft op "Versturen…" tot de golf klaar is (onFinish): geen tweede klik en geen
      // terugspringende knop terwijl het pakket de foto's maakt. De selectie wist onFinish ook.
    } catch (err: unknown) {
      if (err instanceof OnzekereBoeking) {
        setNakijken(true);
        setError("De verbinding viel weg. We kijken na of je aanvraag binnen is. Dit duurt ongeveer een minuut.");
        const vrij = await tijdenNogVrij(slotIds);
        setNakijken(false);
        const een = slotIds.length === 1;
        if (vrij) {
          setError(`Je aanvraag is niet doorgekomen. Je ${een ? "tijd is" : "tijden zijn"} nog vrij, dus je kunt hem opnieuw versturen.`);
        } else if (vrij === false) {
          const trainer = TRAINERS.find(t => t.id === selectedTrainer) ?? TRAINERS[0];
          setSelectedSlotIds(new Set());
          setSchedule("loading");
          setError(`${een ? "Je tijd is" : "Een of meer van je tijden zijn"} niet meer vrij. Waarschijnlijk is je aanvraag binnen en dan appt ${trainer.name.split(" ")[0]} je. Hoor je niets? Kies dan een andere tijd.`);
        } else {
          setError(BOEKING_ONZEKER);
        }
      } else {
        setError(err instanceof Error ? err.message : "Er is iets misgegaan.");
      }
      setSubmitting(false);
    }
  }

  const confirmation = successData && (
    <div className="success-block" ref={successRef}>
      <CheckCircle/>
      <h3 className="success-title">Aanvraag verzonden! 🎾</h3>
      <p className="success-sub">
        {successData.bookedSlots.length === 1
          ? `Je aanvraag is ontvangen. ${successData.trainerName.split(" ")[0]} neemt zo spoedig mogelijk contact op via WhatsApp.`
          : `Je ${successData.bookedSlots.length} aanvragen zijn ontvangen. ${successData.trainerName.split(" ")[0]} neemt zo spoedig mogelijk contact op via WhatsApp.`}
      </p>
      <div className="success-card">
        <div className="success-card-row">
          <span className="success-card-label">Naam</span>
          <span className="success-card-value">{successData.name}</span>
        </div>
        <div className="success-card-row">
          <span className="success-card-label">Trainer</span>
          <span className="success-card-value">{successData.trainerName}</span>
        </div>
        <div className="success-card-row">
          <span className="success-card-label">Spelers</span>
          <span className="success-card-value">{successData.players}</span>
        </div>
        <div className="success-card-row" style={{ alignItems: "flex-start" }}>
          <span className="success-card-label">{successData.bookedSlots.length === 1 ? "Slot" : `Slots (${successData.bookedSlots.length})`}</span>
          <span className="success-card-value" style={{ textAlign: "right" }}>
            {successData.bookedSlots.map((s) => {
              const t = getTime(s);
              const p = getPrice(successData.players, t, s.date);
              return (
                <span key={s.id} style={{ display: "block" }}>
                  ✅ {DAY_FULL_NL[parseDateLocal(slotDateKey(s.date)).getDay()]}{" "}
                  {parseDateLocal(slotDateKey(s.date)).getDate()}{" "}
                  {MONTH_SHORT_NL[parseDateLocal(slotDateKey(s.date)).getMonth()]} · {t}
                  {successData.bookedSlots.length > 1 && <> — €{p}</>}
                </span>
              );
            })}
            {successData.failedSlots.map((f, i) => (
              <span key={`f-${i}`} style={{ display: "block", color: "#a00" }}>
                ❌ {f.slot
                  ? `${DAY_FULL_NL[parseDateLocal(slotDateKey(f.slot.date)).getDay()]} ${parseDateLocal(slotDateKey(f.slot.date)).getDate()} ${MONTH_SHORT_NL[parseDateLocal(slotDateKey(f.slot.date)).getMonth()]} · ${getTime(f.slot)}`
                  : "onbekend slot"}
                {" "}
                <small>({f.error})</small>
              </span>
            ))}
          </span>
        </div>
        <div className="success-card-row success-card-row--total">
          <span className="success-card-label">Totaal</span>
          <span className="success-card-total">€{successData.total}</span>
        </div>
      </div>
      <button className="btn-primary" style={{ marginTop:24 }} onClick={handleBookMore}>
        Nog meer slots boeken
      </button>
    </div>
  );

  const daySlots = selectedDate ? (slotsByDate.get(selectedDate) ?? []) : [];
  const selectedTrainerData = TRAINERS.find(t => t.id === selectedTrainer);

  return (
    <div className="page-root">

      {/* ── TOPNAV ── (links links · logo midden · CTA rechts) */}
      <nav className={`site-nav${menuOpen ? " site-nav--open" : ""}`}>
        <div className="site-nav-left" id="site-nav-menu" onClick={() => setMenuOpen(false)}>
          <a href="#trainers" className="site-nav-link">Trainers</a>
          <a href="/clinics" className="site-nav-link">Clinics</a>
          <a href="/video-analyse" className="site-nav-link">Video-analyse</a>
          <a href="#rackettest" className="site-nav-link">Rackets testen</a>        </div>
        <div className="site-nav-brand">
          <img src="/phh-pin.svg" alt="" aria-hidden className="site-nav-logo-img" />
          <span className="site-nav-wordmark">Padel <span className="site-nav-wordmark-hub">Hub</span> Hoorn</span>
        </div>
        <div className="site-nav-cta-wrap">
          <button className="site-nav-cta" onClick={() => bookingRef.current?.scrollIntoView({ behavior: "smooth" })}>
            Boek nu →
          </button>
        </div>
        <button
          className="site-nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="site-nav-menu"
          aria-label={menuOpen ? "Menu sluiten" : "Menu openen"}
          onClick={() => setMenuOpen(o => !o)}
        >
          <span className="site-nav-toggle-bar" />
          <span className="site-nav-toggle-bar" />
        </button>
      </nav>

      {/* ── HERO ── */}
      {/* Scroll-scène: de hero plakt bovenaan; bij scrollen krimpt de video tot een kaart
          met de kaderlijn, en verschijnt de tagline. Animatie in components/Motion.tsx. */}
      <div className="hero-track" data-hero-track>
      <section className="hero" data-hero>
        <div className="hero-media" data-hero-media>
          <video className="hero-video" data-hero-video autoPlay muted loop playsInline preload="metadata" poster="/hero-poster.jpg">
            <source src="/hero.webm" type="video/webm"/>
            <source src="/hero.mp4"  type="video/mp4"/>
          </video>
          <div className="hero-overlay" data-hero-overlay aria-hidden/>
          <div className="hero-glow"    aria-hidden/>
        </div>
        <div className="hero-frame" aria-hidden>
          <span className="hero-frame-line hero-frame-line--t" data-frame-line/>
          <span className="hero-frame-line hero-frame-line--r" data-frame-line/>
          <span className="hero-frame-line hero-frame-line--b" data-frame-line/>
          <span className="hero-frame-line hero-frame-line--l" data-frame-line/>
        </div>
        <div className="hero-inner" data-hero-copy>
          <div className="hero-badge" data-hero-intro>
            <span className="hero-badge-dot"/>
            Hoorn · Sportcentrum
          </div>
          <h1 className="hero-title" aria-label="Boek een les">
            {["Boek", "een", "les"].map((w) => (
              <span key={w} className="hero-word" aria-hidden><span data-hero-word>{w}</span></span>
            ))}
          </h1>
          <p className="hero-sub" data-hero-intro>
            Padelles bij Sportcentrum Hoorn, alleen of met maximaal 3 vrienden.
          </p>
          <button className="hero-cta" data-hero-intro onClick={() => bookingRef.current?.scrollIntoView({ behavior:"smooth" })}>
            Plan je eerste les →
          </button>
          <p className="hero-proof" data-hero-intro>Vanaf {PRICE_FROM} per persoon · Geen abonnement</p>
        </div>
        <div className="hero-after" aria-hidden>
          <p className="hero-after-title" data-hero-after>Het spel zit in de details.</p>
        </div>
        <button className="hero-scroll" onClick={() => bookingRef.current?.scrollIntoView({ behavior:"smooth" })} aria-label="Scroll naar trainers">
          <ChevronDown/>
        </button>
      </section>
      </div>

      {/* ── BOOKING ── */}
      <section className="bk-section" id="trainers" ref={bookingRef}>
        <div className="bk-inner">

          {/* ── TRAINER PICKER (altijd zichtbaar; filtert naar geselecteerde) ── */}
          {!selectedTrainer && (
            <>
              <h2 className="section-title" style={{ textAlign:"center", marginBottom:16 }}>Kies je trainer</h2>
              <p className="section-sub">Klik op een trainer om beschikbare lessen te zien.</p>
            </>
          )}
          <TrainerPicker trainers={TRAINERS} onSelect={handleSelectTrainer} selectedId={selectedTrainer} />

          {/* ── KALENDER REVEAL (soepel naar beneden) ── */}
          <AnimatePresence>
          {selectedTrainer && (
            <motion.div
              ref={calendarRef}
              key={selectedTrainer}
              className="cal-reveal"
              initial={{ opacity: 0, y: 32 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="cal-trainer-bar">
                <img
                  src={selectedTrainerData?.photoSrc ?? "/arn-photo.jpg"}
                  alt={selectedTrainerData?.name ?? "Trainer"}
                  className="cal-trainer-bar-photo"
                  onError={(e) => { (e.target as HTMLImageElement).src = "/arn-photo.jpg"; }}
                />
                <div className="cal-trainer-bar-info">
                  <p className="cal-trainer-bar-role">{selectedTrainerData?.role}</p>
                  <p className="cal-trainer-bar-name">{selectedTrainerData?.name}</p>
                </div>
                <button className="cal-trainer-bar-back" onClick={handleBackToTrainers}>← andere trainer</button>
              </div>
              <div>
                {error && selectedSlotIds.size === 0 && <div ref={inBeeld} role="alert" className="error-msg">{error}</div>}
                {schedule !== "ready" ? (
                  <div className="empty-state" role="status">
                    {schedule === "loading" ? "Vrije banen controleren…" : "We kunnen de banen nu niet controleren. We proberen het zo opnieuw."}
                  </div>
                ) : slots.length === 0 ? (
                  <div className="empty-state">
                    Geen beschikbare lessen bij {selectedTrainerData?.name ?? "deze trainer"} — check later opnieuw of kies een andere trainer.
                  </div>
                  ) : successData && golfRustig ? (
                    confirmation
                  ) : (
                    /* De boeking gaat met een golf vanaf de bevestigknop over in het successcherm
                       (Arn, 19 nov 2026: libraries.dev/waves). Met minder beweging: een overvloeier. */
                    <DistortionWave
                      className="golf"
                      revealed={!!successData}
                      source={submitRef}
                      type="vertical"
                      palette="green"
                      revealedContent={successData ? <div className="golf-succes" style={{ paddingTop: succesTop }}>
                        {confirmation}
                      </div> : null}
                      onFinish={(klaar) => {
                        if (!klaar) return;
                        succesWas.current = successRef.current?.getBoundingClientRect().top ?? null;
                        // Nu pas de selectie wissen: zo blijft het formulier staan zolang de golf eroverheen gaat
                        setFormData((current) => ({ ...current, players: 2 }));
                        setPlayersSelected(false);
                        setSelectedSlotIds(new Set());
                        setSelectedDate(null);
                        setGolfRustig(true);
                        setSubmitting(false);
                      }}
                    >
                    <div ref={layoutRef}>
                  <div className="bk-layout">

                    {/* ── LEFT: Calendar ── */}
                    <div className="bk-cal-col">
                      <div className="bk-cal-desktop">
                        <div className="bk-cal-nav">
                          <button className="bk-cal-arrow" onClick={prevMonth} aria-label="Vorige maand"><ChevronLeft/></button>
                          <span className="bk-cal-title">{MONTH_LONG_NL[viewMonth]} {viewYear}</span>
                          <button className="bk-cal-arrow" onClick={nextMonth} aria-label="Volgende maand"><ChevronRight/></button>
                        </div>
                        <div className="bk-cal-headers">
                          {CAL_HEADERS.map(h => <span key={h} className="bk-cal-hdr">{h}</span>)}
                        </div>
                        <div className="bk-cal-grid">
                          {calCells.map((d, i) => {
                            if (!d) return <span key={`pad-${i}`} className="bk-cell bk-cell--pad"/>;
                            const key   = toDateKey(d);
                            const avail = slotsByDate.has(key);
                            const sel   = selectedDate === key;
                            const isToday = key === today;
                            const selCount = selectedCountByDate.get(key) ?? 0;
                            return (
                              <button
                                key={key}
                                disabled={!avail}
                                onClick={() => avail && handleSelectDate(key)}
                                className={[
                                  "bk-cell",
                                  avail   ? "bk-cell--avail"  : "bk-cell--grey",
                                  sel     ? "bk-cell--sel"    : "",
                                  isToday ? "bk-cell--today"  : "",
                                  selCount > 0 ? "bk-cell--in-cart" : "",
                                ].filter(Boolean).join(" ")}
                              >
                                {d.getDate()}
                                {avail && selCount === 0 && <span className="bk-cell-dot"/>}
                                {selCount > 0 && <span className="bk-cell-count">{selCount}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* ── RIGHT: Slots + Form ── */}
                    <div className="bk-slots-col">
                      {!selectedDate ? (
                        <p className="bk-placeholder">← Kies een dag in de kalender</p>
                      ) : (
                        <>
                          <h3 className="bk-slots-heading">
                            Beschikbaar op{" "}
                            {DAY_FULL_NL[parseDateLocal(selectedDate).getDay()]}{" "}
                            {parseDateLocal(selectedDate).getDate()}{" "}
                            {MONTH_SHORT_NL[parseDateLocal(selectedDate).getMonth()]}
                          </h3>
                          <p className="bk-slots-hint">Tip: tik meerdere tijden aan om in één keer te boeken.</p>

                          <div className="bk-slots-list">
                            {daySlots.map(slot => {
                              const active = selectedSlotIds.has(slot.id);
                              return (
                                <button
                                  key={slot.id}
                                  onClick={() => handleToggleSlot(slot.id)}
                                  className={`bk-slot-row${active ? " bk-slot-row--active" : ""}`}
                                  aria-pressed={active}
                                >
                                  <span className="bk-slot-check" aria-hidden>{active ? "✓" : ""}</span>
                                  <span className="bk-slot-time">{getTime(slot)}</span>
                                  <span className="bk-slot-meta">{slot.duration} min</span>
                                </button>
                              );
                            })}
                          </div>

                          {selectedSlotIds.size > 0 && (
                            <div className="bk-form-wrap" ref={formRef}>
                              {/* Cart-overzicht */}
                              <div className="bk-cart">
                                <div className="bk-cart-head">
                                  <span className="bk-cart-title">Jouw selectie ({cartSlots.length})</span>
                                  <span className="bk-cart-total">€{totalPrice}</span>
                                </div>
                                <ul className="bk-cart-list">
                                  {cartSlots.map(s => {
                                    const d = parseDateLocal(slotDateKey(s.date));
                                    const t = getTime(s);
                                    return (
                                      <li key={s.id} className="bk-cart-row">
                                        <span className="bk-cart-label">
                                          {DAY_FULL_NL[d.getDay()].slice(0,2)} {d.getDate()} {MONTH_SHORT_NL[d.getMonth()]} · {t}
                                          <small className="bk-cart-meta"> · {s.duration}&nbsp;min</small>
                                        </span>
                                        <span className="bk-cart-price">€{getPrice(formData.players, t, s.date)}</span>
                                        <button
                                          type="button"
                                          className="bk-cart-remove"
                                          onClick={() => handleRemoveFromCart(s.id)}
                                          aria-label={`Verwijder ${t} uit selectie`}
                                        >✕</button>
                                      </li>
                                    );
                                  })}
                                </ul>
                                <small className="bk-cart-note">incl. baanhuur (€20 dal / €30 piek: vanaf 17:00 &amp; weekend)</small>
                              </div>

                              {error && <div key={error} ref={inBeeld} role="alert" className="error-msg">{error}</div>}
                              <form onSubmit={handleSubmit} className="bk-form">
                                <div className="field">
                                  <label className="field-label">Aantal spelers <small style={{ fontWeight: 400, color: "#666" }}>(geldt voor alle gekozen lessen)</small></label>
                                  <div className="players-grid">
                                    {[1,2,3,4].map(n => (
                                      <button
                                        key={n} type="button"
                                        disabled={n > maxPlayers}
                                        className={`player-btn${n <= maxPlayers && playersSelected && formData.players === n ? " player-btn--active" : ""}`}
                                        onClick={() => {
                                          setFormData(f => ({ ...f, players: n }));
                                          setPlayersSelected(true);
                                        }}
                                      >{n}</button>
                                    ))}
                                  </div>
                                  {maxPlayers < 4 && (
                                    <p className="price-hint" role="status">Maximaal {maxPlayers} {maxPlayers === 1 ? "speler" : "spelers"} per les.</p>
                                  )}
                                  {playersSelected && !tooManyPlayers && (
                                    <p className="price-hint">
                                      {cartSlots.length === 1
                                        ? <>Prijs: <strong style={{ color:"#16a34a" }}>€{totalPrice}</strong> <small style={{ color:"#6b7280" }}>(incl. €{getBaanhuur(getTime(cartSlots[0]), cartSlots[0].date)} baanhuur)</small></>
                                        : <>Totaal: <strong style={{ color:"#16a34a" }}>€{totalPrice}</strong> <small style={{ color:"#6b7280" }}>voor {cartSlots.length} lessen</small></>}
                                    </p>
                                  )}
                                </div>
                                <div className="field">
                                  <label className="field-label" htmlFor="bk-name">Naam</label>
                                  <input
                                    id="bk-name" type="text" required
                                    className="field-input" placeholder="Jouw naam"
                                    value={formData.name}
                                    onChange={e => setFormData(f => ({ ...f, name: e.target.value }))}
                                  />
                                </div>
                                <div className="field">
                                  <label className="field-label" htmlFor="bk-phone">Telefoon</label>
                                  <input
                                    id="bk-phone" type="tel" required
                                    inputMode="tel" autoComplete="tel"
                                    aria-invalid={phoneIssue ? true : undefined}
                                    aria-describedby="bk-phone-hint"
                                    className={`field-input${phoneIssue ? " field-input--invalid" : ""}`}
                                    placeholder="06 12 34 56 78"
                                    value={formData.phone}
                                    onChange={e => setFormData(f => ({ ...f, phone: e.target.value }))}
                                  />
                                  <p id="bk-phone-hint" className={`phone-hint${phoneIssue ? " phone-hint--error" : ""}`} aria-live="polite">
                                    {phoneIssue
                                      ? phoneIssue
                                      : phoneCanon
                                        ? <>We appen je op <strong>{formatPhone(phoneCanon)}</strong></>
                                        : "Hier sturen we je bevestiging naartoe via WhatsApp."}
                                  </p>
                                </div>
                                <button type="submit" ref={submitRef} disabled={submitting || tooManyPlayers || !phoneCanon} className="btn-confirm">
                                  {submitting
                                    ? <span className="spinner-row"><ThinkingOrb state="composing" size={20} theme="dark" aria-label={nakijken ? "Aanvraag nakijken…" : "Boeking versturen…"} />{nakijken ? "Even nakijken…" : "Versturen…"}</span>
                                    : cartSlots.length === 1
                                      ? "Bevestig boeking"
                                      : `Bevestig boeking (${cartSlots.length} lessen · €${totalPrice})`}
                                </button>
                              </form>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                    </div>
                    </DistortionWave>
                )}
              </div>
            </motion.div>
          )}
          </AnimatePresence>

          {/* ── ANDERE TRAINERS (onder kalender) ── */}
          {selectedTrainer && TRAINERS.filter(t => t.bookable && t.id !== selectedTrainer).length > 0 && (
            <div className="other-trainers-row">
              <p className="other-trainers-label">Of boek bij een andere trainer</p>
              <div className="other-trainers-chips">
                {TRAINERS.filter(t => t.bookable && t.id !== selectedTrainer).map(trainer => (
                  <button
                    key={trainer.id}
                    className="other-trainer-chip"
                    onClick={() => handleSelectTrainer(trainer.id)}
                  >
                    <img
                      src={trainer.photoSrc}
                      alt={trainer.name}
                      className="other-trainer-chip-photo"
                      onError={(e) => { (e.target as HTMLImageElement).src = "/arn-photo.jpg"; }}
                    />
                    <span className="other-trainer-chip-name">{trainer.name.split(" ")[0]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── RITTENKAART MARQUEE (onder de trainers) ── */}
      <section className="ritten-marquee" aria-label="Aanbieding: korting met een 10-rittenkaart">
        <div className="ritten-marquee-track">
          {[0, 1].map((g) => (
            <div className="rm-group" key={g} aria-hidden={g === 1}>
              {Array.from({ length: 3 }).flatMap((_, r) =>
                [
                  "Krijg korting met een 10-rittenkaart",
                  "€75 per les in de daluren",
                  "10 lessen voor €750",
                  "je saldo in elke WhatsApp-bevestiging",
                  "vraag je trainer",
                ].map((p, i) => (
                  <span className="rm-item" key={`${g}-${r}-${i}`}>
                    <span className={i === 0 ? "rm-lead" : "rm-sub"}>{p}</span>
                    <span className="rm-dot" aria-hidden>✦</span>
                  </span>
                ))
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ── KOBRO RACKETTEST ── */}
      <section className="kobro-section" id="rackettest">
        <div className="kobro-inner">
          <div className="kobro-logos">
            <span className="kobro-brand">Padel Hub Hoorn</span>
            <span className="kobro-times">×</span>
            <a href="https://kobro.nl" target="_blank" rel="noopener noreferrer" className="kobro-brand kobro-brand--link">
              {/* TODO: replace with official Kobro SVG logo once available */}
              Kobro
            </a>
          </div>
          <h2 className="kobro-heading">Twijfel over je racket? Test er gratis meerdere tijdens je les.</h2>
          <p className="kobro-body">
            Kobro zit pal naast Sportcentrum Hoorn. Tijdens je les kun je verschillende rackets meenemen en uitproberen. Handig als je twijfelt over een nieuw racket of net begint.
          </p>
          <div className="kobro-ctas">
            <button className="kobro-cta-primary" onClick={() => bookingRef.current?.scrollIntoView({ behavior: "smooth" })}>
              Plan je les →
            </button>
            <a href="https://kobro.nl" target="_blank" rel="noopener noreferrer" className="kobro-cta-secondary">
              Bekijk rackets bij Kobro →
            </a>
          </div>
        </div>
      </section>

      {/* ── ABOUT ── */}
      <TrainerShowcase trainers={TRAINERS} />

      {/* ── COMMUNITY (WhatsApp spelersgroep) ── */}
      <section className="community-section" aria-label="Word lid van de Padel Hub Hoorn community">
        <div className="community-inner">
          <span className="community-eyebrow">Community</span>
          <h2 className="community-heading">Word lid van de Padel Hub community</h2>
          <p className="community-body">
            Vind maatjes op jouw niveau, regel potjes en blijf als eerste op de hoogte van clinics, events en toernooien. Gratis voor iedereen die bij Padel Hub Hoorn speelt.
          </p>
          <a
            className="community-cta"
            href="https://chat.whatsapp.com/G7XrXSZWKlI7YIUheYWf1g"
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg className="community-cta-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden>
              <path fill="currentColor" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21h.01c5.46 0 9.91-4.45 9.91-9.91C21.96 6.45 17.5 2 12.04 2zm0 18.15h-.01c-1.52 0-3.01-.41-4.3-1.18l-.31-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 0 1-1.26-4.35c0-4.54 3.7-8.23 8.24-8.23 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.82c0 4.54-3.69 8.23-8.24 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43-.14-.01-.31-.01-.48-.01-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.02 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.14-1.18-.06-.11-.23-.17-.48-.29z"/>
            </svg>
            Word lid via WhatsApp
          </a>
          <p className="community-note">Spelersgroep · potjes &amp; maatjes · niveaugroepen</p>
          <Link href="/toernooi" className="community-secondary">Organiseer je een toernooitje? Zet het hier klaar →</Link>
        </div>
      </section>

      {/* ── IN HERINNERING (Stephan Horden) ── */}
      <section className="memoriam-section" aria-label="In herinnering aan Stephan Horden">
        <div className="memoriam-inner">
          <img src="/stephan-photo.jpg" alt="Stephan Horden" className="memoriam-photo" />
          <p className="memoriam-eyebrow">In herinnering</p>
          <h2 className="memoriam-name">Stephan Horden</h2>
          <p className="memoriam-body">
            Stephan was een bekend gezicht op de banen in Hoorn, maar nog bekender was zijn mooie grote en vooral witte lach. Als hij binnenkwam voelde je de positieve, vrolijke en enthousiaste energie de ruimte in komen.
          </p>
          <p className="memoriam-body">
            Hij was fanatiek, altijd in voor een potje, en iemand die van padel een familiesport maakte: zijn zoon stond net zo graag op de baan als hij.
          </p>
          <p className="memoriam-close">We zullen hem voor altijd missen ❤️</p>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="site-footer">
        <div className="footer-grid">
          <div className="footer-col">
            <h4 className="footer-col-head">Contact</h4>
            <ul className="footer-col-list">
              <li>Sportcentrum Hoorn</li>
              <li>Holenweg 14a, 1624 PB Hoorn</li>
            </ul>
          </div>
          <div className="footer-col">
            <h4 className="footer-col-head">Aanbod</h4>
            <ul className="footer-col-list">
              <li>Privélessen (1 tot 4 personen)</li>
              <li><a href="/clinics" className="footer-link">Clinics &amp; bedrijfsuitjes</a></li>
              <li><a href="/video-analyse" className="footer-link">Video-analyse</a></li>
              <li><Link href="/toernooi" className="footer-link">Toernooitje organiseren</Link></li>
            </ul>
          </div>
          <div className="footer-col">
            <h4 className="footer-col-head">Trainers</h4>
            <ul className="footer-col-list">
              {TRAINERS.map(t => <li key={t.id}>{t.name}</li>)}
            </ul>
          </div>
          <div className="footer-col">
            <h4 className="footer-col-head">Juridisch</h4>
            <ul className="footer-col-list">
              <li><a href="/voorwaarden" className="footer-link">Annulering &amp; voorwaarden</a></li>
              <li><a href="/voorwaarden#privacy" className="footer-link">Privacy</a></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <p className="footer-copy">© {new Date().getFullYear()} Padel Hub Hoorn · Gemaakt door <a href="https://aicompagnie.com" className="footer-link">AI Compagnie</a></p>
        </div>
      </footer>

      {/* ── FLOATING BOOK CTA (verbergt zolang de install-sheet open is) ── */}
      {!installPromptOpen && (
        <FloatingBookCTA onBook={() => bookingRef.current?.scrollIntoView({ behavior: "smooth" })} />
      )}
      <Motion />

      {/* ── INSTALL PROMPT (alleen homepage) ── */}
      <InstallPrompt
        bookingSucceeded={successData !== null}
        onOpenChange={setInstallPromptOpen}
      />
    </div>
  );
}
