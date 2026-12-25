export type PostKind = "request" | "offer";
export type RequestFor = "self" | "someone_else";
export type TravelerRelation =
  | "parent"
  | "parents"
  | "grandparent"
  | "relative"
  | "spouse"
  | "sibling"
  | "child"
  | "friend"
  | "other";

export interface AssistancePost {
  id: string;
  kind: PostKind;
  name: string;
  initials: string;
  verified: boolean;
  title: string;
  flight: string;
  from: string;
  to: string;
  date: string;
  time: string;
  amount: number;
  currency: string;
  negotiable: boolean;
  details: string;
  requestFor?: RequestFor;
  travelerRelation?: TravelerRelation;
  travelerName?: string;
  languages?: string[];
  assistanceTags?: string[];
  createdAt: string;
}

export type NewAssistancePost = Omit<AssistancePost, "id" | "createdAt">;

export interface FlightLookupResult {
  flight: string;
  airline: string;
  airlineCode: string;
  status: string;
  from: string;
  to: string;
  fromCode: string;
  toCode: string;
  date: string;
  departureTime: string;
  arrivalTime: string;
  departureTerminal: string;
  departureGate: string;
  arrivalTerminal: string;
  arrivalGate: string;
  aircraft: string;
  cached?: boolean;
  matches?: FlightLookupResult[];
}
