import { EXAMPLE_GAME_PGN } from '../utils/lichessApi';

export interface FamousGamePreset {
  id: string;
  title: string;
  white: string;
  black: string;
  year: number;
  event: string;
  result: '1-0' | '0-1' | '1/2-1/2';
  orientation: 'white' | 'black';
  opening: string;
  movesCount: number;
  pgn: string;
}

export const FAMOUS_GAMES: FamousGamePreset[] = [
  {
    id: 'opera1858',
    title: 'The Opera Game',
    white: 'Paul Morphy',
    black: 'Duke Karl & Count Isouard',
    year: 1858,
    event: 'Paris',
    result: '1-0',
    orientation: 'white',
    opening: 'Philidor Defense',
    movesCount: 17,
    pgn: EXAMPLE_GAME_PGN,
  },
  {
    id: 'immortal1851',
    title: 'The Immortal Game',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    year: 1851,
    event: 'London',
    result: '1-0',
    orientation: 'white',
    opening: "King's Gambit Accepted",
    movesCount: 23,
    pgn: `[Event "London"]
[Site "London ENG"]
[Date "1851.06.21"]
[White "Adolf Anderssen"]
[Black "Lionel Kieseritzky"]
[Result "1-0"]
[ECO "C33"]
[Opening "King's Gambit Accepted"]

1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6
7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1! cxb5 12. h4 Qg6
13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2
18. Bd6! Bxg1 19. e5! Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+!! { Queen sacrifice to clear the e7 square for mate! }
22... Nxf6 23. Be7# 1-0`,
  },
  {
    id: 'evergreen1852',
    title: 'The Evergreen Game',
    white: 'Adolf Anderssen',
    black: 'Jean Dufresne',
    year: 1852,
    event: 'Berlin',
    result: '1-0',
    orientation: 'white',
    opening: 'Evans Gambit',
    movesCount: 24,
    pgn: `[Event "Berlin"]
[Site "Berlin GER"]
[Date "1852.??.??"]
[White "Adolf Anderssen"]
[Black "Jean Dufresne"]
[Result "1-0"]
[ECO "C52"]
[Opening "Evans Gambit"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4
7. O-O d3 8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8
13. Qa4 Bb6 14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+! gxf6
18. exf6 Rg8 19. Rad1!! { Leaving the knight hanging to set up a lethal pin. } 19... Qxf3
20. Rxe7+! Nxe7 21. Qxd7+!! { Deflection queen sacrifice for the forced mate! } 21... Kxd7
22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7# 1-0`,
  },
  {
    id: 'rotlewi-rubinstein1907',
    title: "Rubinstein's Immortal",
    white: 'Georg Rotlewi',
    black: 'Akiba Rubinstein',
    year: 1907,
    event: 'Łódź',
    result: '0-1',
    orientation: 'black',
    opening: 'Tarrasch Defense',
    movesCount: 25,
    pgn: `[Event "Lodz"]
[Site "Lodz POL"]
[Date "1907.12.26"]
[Round "6"]
[White "Georg Rotlewi"]
[Black "Akiba Rubinstein"]
[Result "0-1"]
[ECO "D32"]
[Opening "Tarrasch Defense"]

1. d4 d5 2. Nf3 e6 3. e3 c5 4. c4 Nc6 5. Nc3 Nf6 6. dxc5 Bxc5
7. a3 a6 8. b4 Bd6 9. Bb2 O-O 10. Qd2 Qe7 11. Bd3 dxc4 12. Bxc4 b5
13. Bd3 Rd8 14. Qe2 Bb7 15. O-O Ne5 16. Nxe5 Bxe5 17. f4 Bc7
18. e4 Rac8 19. e5 Bb6+ 20. Kh1 Ng4 21. Be4 Qh4 22. g3 Rxc3!! { Eliminating the defender of e4 while leaving the queen en prise! }
23. gxh4 Rd2!! { Second rook sacrifice overloading White's queen. } 24. Qxd2 Bxe4+
25. Qg2 Rh3! { Checkmate is unstoppable on h2 or g2. } 0-1`,
  },
  {
    id: 'gold-coin1912',
    title: 'The Gold Coin Game',
    white: 'Stefan Levitsky',
    black: 'Frank Marshall',
    year: 1912,
    event: 'Breslau',
    result: '0-1',
    orientation: 'black',
    opening: 'French Defense',
    movesCount: 23,
    pgn: `[Event "DSB Kongress"]
[Site "Breslau GER"]
[Date "1912.07.20"]
[Round "6"]
[White "Stefan Levitsky"]
[Black "Frank Marshall"]
[Result "0-1"]
[ECO "B40"]
[Opening "French Defense"]

1. d4 e6 2. e4 d5 3. Nc3 c5 4. Nf3 Nc6 5. exd5 exd5 6. Be2 Nf6
7. O-O Be7 8. Bg5 O-O 9. dxc5 Be6 10. Nd4 Bxc5 11. Nxe6 fxe6
12. Bg4 Qd6 13. Bh3 Rae8 14. Qd2 Bb4 15. Bxf6 Rxf6 16. Rad1 Qc5
17. Qe2 Bxc3 18. bxc3 Qxc3 19. Rxd5 Nd4 20. Qh5 Ref8 21. Re5 Rh6
22. Qg5 Rxh3 23. Rc5 Qg3!! { Legend says spectators showered the board with gold coins! } 0-1`,
  },
  {
    id: 'immortal-zugzwang1923',
    title: 'Immortal Zugzwang Game',
    white: 'Friedrich Sämisch',
    black: 'Aron Nimzowitsch',
    year: 1923,
    event: 'Copenhagen',
    result: '0-1',
    orientation: 'black',
    opening: "Queen's Indian Defense",
    movesCount: 25,
    pgn: `[Event "Copenhagen"]
[Site "Copenhagen DEN"]
[Date "1923.??.??"]
[White "Friedrich Sämisch"]
[Black "Aron Nimzowitsch"]
[Result "0-1"]
[ECO "E18"]
[Opening "Queen's Indian Defense"]

1. d4 Nf6 2. c4 e6 3. Nf3 b6 4. g3 Bb7 5. Bg2 Be7 6. Nc3 O-O
7. O-O d5 8. Ne5 c6 9. cxd5 cxd5 10. Bf4 a6 11. Rc1 b5 12. Qb3 Nc6
13. Nxc6 Bxc6 14. h3 Qd7 15. Kh2 Nh5 16. Bd2 f5 17. Qd1 b4 18. Nb1 Bb5
19. Rg1 Bd6 20. e4 fxe4 21. Qxh5 Rxf2 22. Qg5 Raf8 23. Kh1 R8f5
24. Qe3 Bd3 25. Rce1 h6!! { Total paralysis — White is in pure middlegame zugzwang! } 0-1`,
  },
  {
    id: 'game-of-the-century1956',
    title: 'The Game of the Century',
    white: 'Donald Byrne',
    black: 'Bobby Fischer',
    year: 1956,
    event: 'New York',
    result: '0-1',
    orientation: 'black',
    opening: 'Grünfeld Defense',
    movesCount: 41,
    pgn: `[Event "Rosenwald Memorial"]
[Site "New York, NY USA"]
[Date "1956.10.17"]
[Round "8"]
[White "Donald Byrne"]
[Black "Bobby Fischer"]
[Result "0-1"]
[ECO "D92"]
[Opening "Grünfeld Defense"]

1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4
7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4!! 12. Qa3 Nxc3
13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6!! { 13-year-old Fischer leaves his queen hanging! }
18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+
23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2
28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5
33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+
38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2# 0-1`,
  },
  {
    id: 'fischer-spassky1972-g6',
    title: 'Fischer vs Spassky (G6)',
    white: 'Bobby Fischer',
    black: 'Boris Spassky',
    year: 1972,
    event: 'Reykjavík WCh',
    result: '1-0',
    orientation: 'white',
    opening: "Queen's Gambit Declined",
    movesCount: 41,
    pgn: `[Event "World Championship Match"]
[Site "Reykjavik ISL"]
[Date "1972.07.23"]
[Round "6"]
[White "Bobby Fischer"]
[Black "Boris Spassky"]
[Result "1-0"]
[ECO "D59"]
[Opening "Queen's Gambit Declined: Tartakower"]

1. c4 e6 2. Nf3 d5 3. d4 Nf6 4. Nc3 Be7 5. Bg5 O-O 6. e3 h6
7. Bh4 b6 8. cxd5 Nxd5 9. Bxe7 Qxe7 10. Nxd5 exd5 11. Rc1 Be6
12. Qa4 c5 13. Qa3 Rc8 14. Bb5 a6 15. dxc5 bxc5 16. O-O Ra7
17. Be2 Nd7 18. Nd4 Qf8 19. Nxe6 fxe6 20. e4 d4 21. f4 Qe7
22. e5 Rb8 23. Bc4 Kh8 24. Qh3 Nf8 25. b3 a5 26. f5 exf5
27. Rxf5 Nh7 28. Rcf1 Qd8 29. Qg3 Re7 30. h4 Rbb7 31. e6 Rbc7
32. Qe5 Qe8 33. a4 Qd8 34. R1f2 Qe8 35. R2f3 Qd8 36. Bd3 Qe8
37. Qe4 Nf6 38. Rxf6! gxf6 39. Rxf6 Kg8 40. Bc4 Kh8 41. Qf4! { Spassky resigned and joined the applause! } 1-0`,
  },
  {
    id: 'octopus-knight1985',
    title: 'The Octopus Knight (G16)',
    white: 'Anatoly Karpov',
    black: 'Garry Kasparov',
    year: 1985,
    event: 'Moscow WCh',
    result: '0-1',
    orientation: 'black',
    opening: 'Sicilian Defense',
    movesCount: 40,
    pgn: `[Event "World Championship Match"]
[Site "Moscow URS"]
[Date "1985.10.15"]
[Round "16"]
[White "Anatoly Karpov"]
[Black "Garry Kasparov"]
[Result "0-1"]
[ECO "B44"]
[Opening "Sicilian Defense"]

1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nb5 d6 6. c4 Nf6
7. N1c3 a6 8. Na3 d5 9. cxd5 exd5 10. exd5 Nb4 11. Be2 Bc5
12. O-O O-O 13. Bf3 Bf5 14. Bg5 Re8 15. Qd2 b5 16. Rad1 Nd3! { Kasparov's legendary "octopus knight" paralyzes White! }
17. Nab1 h6 18. Bh4 b4 19. Na4 Bd6 20. Bg3 Rc8 21. b3 g5
22. Bxd6 Qxd6 23. g3 Nd7 24. Bg2 Qf6 25. a3 a5 26. axb4 axb4
27. Qa2 Bg6 28. d6 g4 29. Qd2 Kg7 30. f3 Qxd6 31. fxg4 Qd4+
32. Kh1 Nf6 33. Rf4 Ne4 34. Qxd3 Nf2+ 35. Rxf2 Bxd3 36. Rfd2 Qe3
37. Rxd3 Rc1 38. Nb2 Qf2 39. Nd2 Rxd1+ 40. Nxd1 Re1+ 0-1`,
  },
  {
    id: 'kings-walk1991',
    title: "The King's Walk",
    white: 'Nigel Short',
    black: 'Jan Timman',
    year: 1991,
    event: 'Tilburg',
    result: '1-0',
    orientation: 'white',
    opening: "Alekhine's Defense",
    movesCount: 34,
    pgn: `[Event "Interpolis 15th"]
[Site "Tilburg NED"]
[Date "1991.10.21"]
[Round "4"]
[White "Nigel Short"]
[Black "Jan Timman"]
[Result "1-0"]
[ECO "B04"]
[Opening "Alekhine's Defense"]

1. e4 Nf6 2. e5 Nd5 3. d4 d6 4. Nf3 g6 5. Bc4 Nb6 6. Bb3 Bg7
7. Qe2 Nc6 8. O-O O-O 9. h3 a5 10. a4 dxe5 11. dxe5 Nd4
12. Nxd4 Qxd4 13. Re1 e6 14. Nd2 Nd5 15. Nf3 Qc5 16. Qe4 Qb4
17. Bc4 Nb6 18. b3 Nxc4 19. bxc4 Re8 20. Rd1 Qc5 21. Qh4 b6
22. Be3 Qc6 23. Bh6 Bh8 24. Rd8 Bb7 25. Rad1 Bg7 26. R8d7 Rf8
27. Bxg7 Kxg7 28. R1d4 Rae8 29. Qf6+ Kg8 30. h4 h5
31. Kh2! Rc8 32. Kg3! Rce8 33. Kf4! Bc8 34. Kg5!! { Marching the king to h6 to deliver mate on g7! } 1-0`,
  },
  {
    id: 'kasparov-immortal1999',
    title: "Kasparov's Immortal",
    white: 'Garry Kasparov',
    black: 'Veselin Topalov',
    year: 1999,
    event: 'Wijk aan Zee',
    result: '1-0',
    orientation: 'white',
    opening: 'Pirc Defense',
    movesCount: 44,
    pgn: `[Event "Hoogovens Group A"]
[Site "Wijk aan Zee NED"]
[Date "1999.01.20"]
[Round "4"]
[White "Garry Kasparov"]
[Black "Veselin Topalov"]
[Result "1-0"]
[ECO "B07"]
[Opening "Pirc Defense"]

1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5
7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7
12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6
17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4
22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4!! cxd4 25. Re7+! Kb6
26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4
31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1
36. Bf1! Rd2 37. Rd7! Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3
41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7 1-0`,
  },
];
