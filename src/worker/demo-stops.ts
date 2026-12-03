export type StopHit = { code: string; name: string; road: string; lat: number; lon: number; services: string[]; demo?: true };

// DEMO directory: real stop codes, approximate names/coordinates and plausible services. Used only until the weekly load fills D1 (and without a key).
const d = (code: string, name: string, road: string, lat: number, lon: number, services: string): StopHit => ({ code, name, road, lat, lon, services: services.split(","), demo: true });
export const DEMO_STOPS: StopHit[] = [
  d("01012", "Hotel Grand Pacific", "Victoria St", 1.29685, 103.85253, "12,33,961"),
  d("83139", "Blk 80", "Bedok Sth Ave 3", 1.3226, 103.9322, "15,150,155"),
  d("84009", "Bedok Int", "New Upp Changi Rd", 1.3240, 103.9300, "2,5,7,14,16,31,34,36,155"),
  d("75009", "Tampines Int", "Tampines Central 5", 1.3536, 103.9452, "3,4,8,9,10,15,27,29,33,35"),
  d("77009", "Punggol Int", "Punggol Central", 1.4053, 103.9023, "3,34,50,62,82,83,84,85"),
  d("28009", "Jurong East Int", "Jurong Gateway Rd", 1.3333, 103.7422, "78,79,98,160,175,178,334"),
  d("22009", "Boon Lay Int", "Jurong West Ctrl 3", 1.3388, 103.7061, "30,179,182,185,192,199,255"),
  d("46009", "Woodlands Int", "Woodlands Sq", 1.4370, 103.7865, "166,170,901,911,961,967,969"),
  d("54009", "Ang Mo Kio Int", "Ang Mo Kio Ave 8", 1.3699, 103.8494, "22,24,30,50,70,86,162"),
  d("14009", "HarbourFront Int", "Telok Blangah Rd", 1.2653, 103.8219, "10,30,57,65,97,100,131,143"),
];
