export type MarketKind = "swap" | "transfer";

export type MarketLesson = {
  id: string;
  trainer: string;
  date: string;
  start: string;
  end: string;
};

export type MarketOffer = {
  id: string;
  lesson: MarketLesson;
  kind: MarketKind;
  price: number | null;
  mine: boolean;
  requestedByMe: boolean;
  reserved: boolean;
  requestId?: string;
  counterpart?: { name: string; lesson?: MarketLesson };
};

export type MarketBoard = {
  offers: MarketOffer[];
  myLessons: MarketLesson[];
  trainers: Array<{ trainer: string; name: string; following: boolean }>;
};

export const marketPath = "/burza-lekci";
export const marketApi = "/api/lesson-market";
