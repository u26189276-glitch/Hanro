import type { Rng } from '../core/rng';

const FIRST = `Ada Aiko Alba Alfie Alma Amara Amir Anders Andile Anika Anton Aria Arjun Arlo Asha Astrid Ayo Bea Beck Benno Bijan Bram Bruno Cato Cleo Conor
Dani Dario Demi Desta Dina Diyar Dora Edda Eero Efe Eli Elif Elio Emeka Enzo Erin Esme Ezra Farid Faye Femi Finn Fleur Freya Gael Gita Greta Gus Hana Haru Hedda Hugo Ida Idris
Ilse Imani Ines Io Isla Ivo Jaak Jade Jalen Jana Jari Jemma Jonas Joss Juno Kai Kaja Kamal Karim Kato Keira Kendi Kian Kiri Klara Koa Kofi Lale Lars Leila Lena Leo Levi Lina Linus Liv
Lotte Luca Lulu Mads Maeve Malik Marit Mateo Maya Mika Milan Mina Mira Moses Nadia Naomi Nico Nils Nina Noor Nuri Odin Ola Omar Oona Orla Oskar Otis Paz Petra Pia Priya Quinn Rafa Ravi
Reza Rhea Rio Robin Romy Rosa Rune Saba Sami Sanna Santi Seb Selma Shay Sia Silas Simi Skye Sofia Soren Stella Suki Sven Tala Tariq Tess Thabo Theo Tilda Timo Tove Uma Una Vera Vik Willa
Wren Xander Yara Yuki Yusuf Zadie Zain Zane Zara Zoe Zola`.split(/\s+/);
const LAST = `Abara Achter Adeyo Agnew Alder Amsel Arden Ashby Bakker Banerji Barlow Basso Beaumont Bekele Birch Blom Boateng Bosman Brandt Brook Calder Cardoso Castell Chanda
Cole Corrigan Costa Crane Dace Dalgaard Daly Desai Devine Dietz Dlamini Doyle Drummond Duarte Dube Dunmore Eberle Ekwall Elm Emmerich Engel Farrow Fenn Ferreira Finch Fjord Flint Forde Frost
Galvin Garrick Ghosh Gill Glass Gomez Grove Haas Hale Hallam Hartmann Hassan Hawke Heath Hendriks Holt Horvat Hume Ibarra Imai Ingram Isaksen Iyer Jansen Jarrow Joshi Juma Kapoor Karlsen Keane Keller Kemp
Khumalo Kimura Kirk Klein Knox Kovac Kruger Laing Lambert Lark Laurent Lindqvist Lorca Lowe Lund Mabaso Madden Mahlangu Marsh Mbeki Mercer Meyer Mokoena Moran Moss Mulder Nair Nash Naude Ndlovu Nel
Nilsen Nkosi Noble Novak Nyqvist Oakes Obi Odell Okafor Olsen Onyango Orchard Osei Paige Park Patel Pelt Penrose Perera Pike Pillay Prinsloo Quist Rahman Ramos Rask Reddy Reed Rhodes Ribeiro Rook Rossi
Rowe Saito Salter Sandhu Santos Schaap Sen Serrano Shaw Silva Singh Skov Slade Sorley Steyn Stone Strand Sutter Swann Tanaka Tate Teller Thorne Tierney Tran Tully Vale Vance Varga Vega Venter
Vermeer Vos Wade Walsh Ward Weaver Wilder Wolff Wray Yates Yilmaz York Zeller Zhou Ziegler Zulu`.split(/\s+/);

export const randomName = (r: Rng): { first: string; last: string } => ({ first: r.pick(FIRST), last: r.pick(LAST) });

const SPONSOR_A = ['Brindle', 'Northgate', 'Copperline', 'Tidewell', 'Marrow', 'Lantern', 'Pebble', 'Fennick', 'Oxbow', 'Halcyon', 'Rook & Vane', 'Saltmarsh', 'Quillon', 'Bluebottle', 'Dovetail'];
const SPONSOR_B = ['Bakery', 'Ferries', 'Tiles', 'Tyres', 'Tea', 'Umbrellas', 'Boots', 'Radio', 'Cycles', 'Paint', 'Insurance', 'Biscuits', 'Tools', 'Windows'];
export const sponsorName = (r: Rng): string => `${r.pick(SPONSOR_A)} ${r.pick(SPONSOR_B)}`;

/** Towns, clubs and colours are invented. Order is roughly strongest first. */
export const CLUB_SEEDS: [town: string, club: string, short: string, shirt: string, trim: string, shorts: string, pattern: string, icon: number, shape: number][] = [
  ['Port Quillon', 'Quillon Herons', 'QUI', '#f6f6f0', '#1f2a5e', '#1f2a5e', 'plain', 1, 0],
  ['Marrowgate', 'Marrowgate Forge', 'MAR', '#ee5a4f', '#23232f', '#23232f', 'hoops', 10, 5],
  ['Saint Orrin', 'Saint Orrin', 'ORR', '#7a48b8', '#f7c331', '#5a2553', 'sash', 3, 0],
  ['Eastmere', 'Eastmere Lions', 'EAS', '#f7c331', '#23232f', '#23232f', 'plain', 9, 1],
  ['Coldharbour', 'Coldharbour Anchor', 'COL', '#1f2a5e', '#86d3f0', '#1f2a5e', 'hoops', 2, 1],
  ['Vantry', 'Vantry Athletic', 'VAN', '#23955a', '#f6f6f0', '#f6f6f0', 'halves', 5, 5],
  ['Brackwater', 'Brackwater Tide', 'BRA', '#1fa7a0', '#23232f', '#23232f', 'chevron', 7, 2],
  ['High Tarrow', 'Tarrow Towers', 'TAR', '#b2243d', '#dcc48f', '#b2243d', 'stripes', 8, 4],
  ['Lowick', 'Lowick Wanderers', 'LOW', '#f28a2e', '#1f2a5e', '#1f2a5e', 'plain', 6, 0],
  ['Fennimore', 'Fennimore', 'FEN', '#a4d13c', '#1d5b41', '#1d5b41', 'sash', 5, 1],
  ['Dunhallow', 'Dunhallow Bolt', 'DUN', '#23232f', '#f7c331', '#23232f', 'chevron', 4, 3],
  ['Ashcombe', 'Ashcombe United', 'ASH', '#a9b0bf', '#b2243d', '#23232f', 'plain', 0, 5],
  ['Skerry Bay', 'Skerry Bay', 'SKE', '#86d3f0', '#1f2a5e', '#f6f6f0', 'stripes', 7, 0],
  ['Oldmill', 'Oldmill Gears', 'OLD', '#7b4a2d', '#dcc48f', '#7b4a2d', 'halves', 10, 1],
  ['Penhale', 'Penhale Stars', 'PEN', '#f08cb4', '#23232f', '#23232f', 'plain', 6, 3],
  ['Wrenfield', 'Wrenfield', 'WRE', '#1d5b41', '#f7c331', '#f6f6f0', 'hoops', 1, 4],
  ['Harrow Sound', 'Harrow Sound', 'HAR', '#5a2553', '#f08cb4', '#5a2553', 'chevron', 11, 0],
  ['Tilling', 'Tilling Foxes', 'TIL', '#f28a2e', '#f6f6f0', '#23232f', 'halves', 9, 5],
  ['Marlow Cross', 'Marlow Cross', 'MLX', '#ee5a4f', '#f6f6f0', '#1f2a5e', 'sash', 0, 0],
  ['Greywick', 'Greywick Moon', 'GRE', '#23232f', '#a9b0bf', '#a9b0bf', 'plain', 11, 1],
  ['Sandling', 'Sandling Shore', 'SAN', '#1fa7a0', '#dcc48f', '#dcc48f', 'hoops', 7, 2],
  ['Nettlebridge', 'Nettlebridge', 'NET', '#23955a', '#23232f', '#23232f', 'stripes', 5, 3],
  ['Cobble End', 'Cobble End', 'COB', '#b2243d', '#f6f6f0', '#f6f6f0', 'plain', 8, 5],
  ['Little Haven', 'Haven Crown', 'HAV', '#7a48b8', '#f6f6f0', '#23232f', 'stripes', 3, 1],
];
export const DIV_NAMES = ['Premier Circle', 'Second Circle', 'Third Circle'];
export const CUP_NAME = 'Lantern Cup';
