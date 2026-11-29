export type RegionalTown = {
  name: string;
  postcode: string;
};

export type DeliveryRegion = {
  id: string;
  label: string;
  towns: RegionalTown[];
};

export const DELIVERY_REGIONS: DeliveryRegion[] = [
  {
    id: "brisbane",
    label: "Brisbane",
    towns: [
      { name: "Brisbane", postcode: "4000" },
      { name: "New Farm", postcode: "4005" },
      { name: "Fortitude Valley", postcode: "4006" },
      { name: "Nundah", postcode: "4012" },
      { name: "Chermside", postcode: "4032" },
      { name: "Paddington", postcode: "4064" },
      { name: "Toowong", postcode: "4066" },
      { name: "Indooroopilly", postcode: "4068" },
      { name: "South Brisbane", postcode: "4101" },
      { name: "West End", postcode: "4101" },
      { name: "Woolloongabba", postcode: "4102" },
      { name: "Mount Gravatt", postcode: "4122" },
      { name: "Carindale", postcode: "4152" },
      { name: "Wynnum", postcode: "4178" },
      { name: "Manly", postcode: "4179" },
    ],
  },
  {
    id: "redlands-bayside",
    label: "Redlands & Bayside",
    towns: [
      { name: "Wellington Point", postcode: "4160" },
      { name: "Alexandra Hills", postcode: "4161" },
      { name: "Cleveland", postcode: "4163" },
      { name: "Thornlands", postcode: "4164" },
      { name: "Redland Bay", postcode: "4165" },
      { name: "Victoria Point", postcode: "4165" },
      { name: "Capalaba", postcode: "4157" },
    ],
  },
  {
    id: "logan-beenleigh",
    label: "Logan & Beenleigh",
    towns: [
      { name: "Logan Central", postcode: "4114" },
      { name: "Browns Plains", postcode: "4118" },
      { name: "Springwood", postcode: "4127" },
      { name: "Daisy Hill", postcode: "4127" },
      { name: "Shailer Park", postcode: "4128" },
      { name: "Loganholme", postcode: "4129" },
      { name: "Beenleigh", postcode: "4207" },
      { name: "Yarrabilba", postcode: "4207" },
      { name: "Jimboomba", postcode: "4280" },
    ],
  },
  {
    id: "ipswich-springfield",
    label: "Ipswich & Greater Springfield",
    towns: [
      { name: "Springfield Central", postcode: "4300" },
      { name: "Ipswich", postcode: "4305" },
      { name: "Ripley", postcode: "4306" },
      { name: "Rosewood", postcode: "4340" },
    ],
  },
  {
    id: "scenic-rim",
    label: "Scenic Rim",
    towns: [
      { name: "Tamborine Mountain", postcode: "4272" },
      { name: "Canungra", postcode: "4275" },
      { name: "Beaudesert", postcode: "4285" },
      { name: "Kalbar", postcode: "4309" },
      { name: "Boonah", postcode: "4310" },
    ],
  },
  {
    id: "gold-coast-north",
    label: "Gold Coast — North",
    towns: [
      { name: "Ormeau", postcode: "4208" },
      { name: "Pimpama", postcode: "4209" },
      { name: "Coomera", postcode: "4209" },
      { name: "Upper Coomera", postcode: "4209" },
      { name: "Helensvale", postcode: "4212" },
      { name: "Hope Island", postcode: "4212" },
      { name: "Labrador", postcode: "4215" },
      { name: "Southport", postcode: "4215" },
    ],
  },
  {
    id: "gold-coast-central",
    label: "Gold Coast — Central",
    towns: [
      { name: "Nerang", postcode: "4211" },
      { name: "Mudgeeraba", postcode: "4213" },
      { name: "Main Beach", postcode: "4217" },
      { name: "Gold Coast", postcode: "4217" },
      { name: "Surfers Paradise", postcode: "4217" },
      { name: "Broadbeach", postcode: "4218" },
      { name: "Mermaid Beach", postcode: "4218" },
      { name: "Robina", postcode: "4226" },
      { name: "Varsity Lakes", postcode: "4227" },
    ],
  },
  {
    id: "gold-coast-south",
    label: "Gold Coast — South",
    towns: [
      { name: "Miami", postcode: "4220" },
      { name: "Burleigh Heads", postcode: "4220" },
      { name: "Palm Beach", postcode: "4221" },
      { name: "Currumbin", postcode: "4223" },
      { name: "Tugun", postcode: "4224" },
      { name: "Coolangatta", postcode: "4225" },
    ],
  },
  {
    id: "tweed",
    label: "Tweed & Murwillumbah",
    towns: [
      { name: "Murwillumbah", postcode: "2484" },
      { name: "Uki", postcode: "2484" },
      { name: "Tweed Heads", postcode: "2485" },
      { name: "Tweed Heads South", postcode: "2486" },
      { name: "Banora Point", postcode: "2486" },
      { name: "Kingscliff", postcode: "2487" },
      { name: "Chinderah", postcode: "2487" },
      { name: "Casuarina", postcode: "2487" },
      { name: "Cabarita Beach", postcode: "2488" },
      { name: "Bogangar", postcode: "2488" },
      { name: "Pottsville", postcode: "2489" },
    ],
  },
  {
    id: "byron",
    label: "Byron Shire",
    towns: [
      { name: "Bangalow", postcode: "2479" },
      { name: "Byron Bay", postcode: "2481" },
      { name: "Suffolk Park", postcode: "2481" },
      { name: "Ewingsdale", postcode: "2481" },
      { name: "Mullumbimby", postcode: "2482" },
      { name: "Brunswick Heads", postcode: "2483" },
      { name: "Ocean Shores", postcode: "2483" },
      { name: "New Brighton", postcode: "2483" },
      { name: "Billinudgel", postcode: "2483" },
    ],
  },
  {
    id: "ballina",
    label: "Ballina Shire",
    towns: [
      { name: "Alstonville", postcode: "2477" },
      { name: "Wollongbar", postcode: "2477" },
      { name: "Wardell", postcode: "2477" },
      { name: "Ballina", postcode: "2478" },
      { name: "East Ballina", postcode: "2478" },
      { name: "Lennox Head", postcode: "2478" },
    ],
  },
  {
    id: "richmond-valley",
    label: "Richmond Valley",
    towns: [
      { name: "Casino", postcode: "2470" },
      { name: "Coraki", postcode: "2471" },
      { name: "Woodburn", postcode: "2472" },
      { name: "Evans Head", postcode: "2473" },
    ],
  },
  {
    id: "lismore",
    label: "Lismore & surrounds",
    towns: [
      { name: "Lismore", postcode: "2480" },
      { name: "Goonellabah", postcode: "2480" },
      { name: "Nimbin", postcode: "2480" },
      { name: "Clunes", postcode: "2480" },
      { name: "Bexhill", postcode: "2480" },
    ],
  },
  {
    id: "kyogle-inland",
    label: "Kyogle & Northern Rivers inland",
    towns: [
      { name: "Bonalbo", postcode: "2469" },
      { name: "Kyogle", postcode: "2474" },
    ],
  },
  {
    id: "clarence-valley",
    label: "Clarence Valley",
    towns: [
      { name: "Grafton", postcode: "2460" },
      { name: "South Grafton", postcode: "2460" },
      { name: "Lawrence", postcode: "2460" },
      { name: "Ulmarra", postcode: "2462" },
      { name: "Maclean", postcode: "2463" },
      { name: "Yamba", postcode: "2464" },
      { name: "Iluka", postcode: "2466" },
    ],
  },
  {
    id: "coffs-coast",
    label: "Coffs Coast",
    towns: [
      { name: "Coffs Harbour", postcode: "2450" },
      { name: "Sawtell", postcode: "2452" },
      { name: "Toormina", postcode: "2452" },
      { name: "Woolgoolga", postcode: "2456" },
    ],
  },
];

export function findDeliveryRegion(
  town?: string,
  postcode?: string,
): DeliveryRegion | undefined {
  const normalisedTown = town?.trim().toLowerCase();
  return DELIVERY_REGIONS.find((region) =>
    region.towns.some(
      (option) =>
        (normalisedTown && option.name.toLowerCase() === normalisedTown) ||
        (postcode && option.postcode === postcode.trim()),
    ),
  );
}

export function isRegionalTown(
  regionId: string,
  town: string,
  postcode: string,
): boolean {
  return Boolean(
    DELIVERY_REGIONS.find((region) => region.id === regionId)?.towns.some(
      (option) => option.name === town && option.postcode === postcode,
    ),
  );
}
