// Club data migrated from the old website (data/club/*.json, written by scripts/migrate). Files are
// read through import.meta.glob so a missing file means "no data" instead of a broken build.
import type { CommitteeMember, DocumentItem, LinkItem, MinutesItem, Partner } from "./schema";

const files = import.meta.glob<{ default: unknown }>("../../data/club/*.json", { eager: true });
const read = <T>(name: string, fallback: T): T => (files[`../../data/club/${name}.json`]?.default as T) ?? fallback;

export interface Contact { legalName: string; address: string; phone: string; email: string; ico?: string; bank?: string; other?: string[] }

export const contact: Contact = {
  legalName: "Hokejový klub Lány, z.s.",
  address: "Berounská 56, 270 61 Lány",
  phone: "731 189 216",
  email: "hclany@seznam.cz",
  ...read<Partial<Contact>>("contact", {}),
};

const FALLBACK_PARTNERS: Partner[] = [
  { name: "Obec Lány", url: "http://www.obec-lany.cz/", main: true },
  { name: "Hospoda Narpa Lány", url: "http://www.narpa.cz/" },
  { name: "Renesance s.r.o.", url: "http://zbrane.renesancecz.cz/" },
  { name: "Stekostav", url: "http://www.steko-stav.cz/" },
  { name: "Hořejší interiéry", url: "http://www.horejsi-interiery.cz/" },
  { name: "Autotreid spol. s r.o.", url: "http://www.autotreid.cz/" },
  { name: "Open solution s.r.o.", url: "http://www.opensolution.cz/" },
  { name: "Ludvík Hnízdil – zemní a výkopové práce Beroun", url: null },
  { name: "Destro spol. s r.o.", url: "http://destro.cz/" },
  { name: "Pa & Ha s.r.o.", url: "http://www.pa-ha.cz/" },
];

export const partners: Partner[] = read<Partner[]>("partners", FALLBACK_PARTNERS);
export const committee: CommitteeMember[] = read<CommitteeMember[]>("committee", []);
export const documents: DocumentItem[] = read<DocumentItem[]>("documents", []);
export const minutes: MinutesItem[] = read<MinutesItem[]>("minutes", []);
export const links: LinkItem[] = read<LinkItem[]>("links", []);
export const historyImages: { file: string; caption?: string }[] = read("history-images", []);

export const VENUES = {
  rakovnik: { name: "Zimní stadion Rakovník", map: "https://www.google.com/maps/search/?api=1&query=Zimn%C3%AD+stadion+Rakovn%C3%ADk" },
  lany: { name: "Lány (sídlo klubu)", map: "https://www.google.com/maps/search/?api=1&query=Berounsk%C3%A1+56%2C+270+61+L%C3%A1ny" },
  dobris: { name: "Zimní stadion Dobříš", map: "https://maps.app.goo.gl/dA5oLW4G2pE94ee38" },
};
