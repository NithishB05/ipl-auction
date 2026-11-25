export const TEAMS = [
  { key: 'CSK', label: 'Chennai Super Kings (CSK)', logo: 'https://documents.iplt20.com/ipl/CSK/logos/Logooutline/CSKoutline.png' },
  { key: 'MI', label: 'Mumbai Indians (MI)', logo: 'https://documents.iplt20.com/ipl/MI/Logos/Logooutline/MIoutline.png' },
  { key: 'RCB', label: 'Royal Challengers Bengaluru (RCB)', logo: 'https://documents.iplt20.com/ipl/RCB/Logos/Logooutline/RCBoutline.png' },
  { key: 'KKR', label: 'Kolkata Knight Riders (KKR)', logo: 'https://documents.iplt20.com/ipl/KKR/Logos/Logooutline/KKRoutline.png' },
  { key: 'GT', label: 'Gujarat Titans (GT)', logo: 'https://documents.iplt20.com/ipl/GT/Logos/Logooutline/GToutline.png' },
  { key: 'LSG', label: 'Lucknow Super Giants (LSG)', logo: 'https://documents.iplt20.com/ipl/LSG/Logos/Logooutline/LSGoutline.png' },
  { key: 'RR', label: 'Rajasthan Royals (RR)', logo: 'https://documents.iplt20.com/ipl/RR/Logos/Logooutline/RRoutline.png' },
  { key: 'SRH', label: 'Sunrisers Hyderabad (SRH)', logo: 'https://documents.iplt20.com/ipl/SRH/Logos/Logooutline/SRHoutline.png' },
  { key: 'DC', label: 'Delhi Capitals (DC)', logo: 'https://documents.iplt20.com/ipl/DC/Logos/LogoOutline/DCoutline.png' },
  { key: 'PBKS', label: 'Punjab Kings (PBKS)', logo: 'https://documents.iplt20.com/ipl/PBKS/Logos/Logooutline/PBKSoutline.png' },
];

export const TEAM_LOGOS = Object.fromEntries(TEAMS.map((t) => [t.key, t.logo]));
