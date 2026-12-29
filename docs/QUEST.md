# The coin hunt: the game loop of Moving World

Asked for on 2026-12-28. Read docs/ARCHITECTURE.md and docs/MULTIPLAYER.md first. House rules hold: no magic (everything is wood, rope, stone, water and weight), no idols, shrines or ritual looking circles, no music, no invisible walls, small interface.

## The loop, as a player hears it
1. You start at the Coin Stone by the old willow. Its four hollows are empty.
2. Walk to any landmark. Each has a map in a box on a post. Whoever takes one has a map. (The right mouse button, held while the map is open, turns it round to show it to the others.)
3. The first map shows four red crosses. Pick one, go there, solve what stands there, win its coin.
4. A coin is out: it hangs on the back of whoever carries it, with a rim of gold light and gold dust about them. The crosses go, a ring shows the way home, everything else is locked, nobody can travel by bench.
5. Set the coin into the stone. The crosses come back. Four coins: turn the stone for four new places.
6. 12 landmarks with 4 puzzles each = 48 coins = 100 %. Every round hoists one more pennant on the pole at the start.
Travel between benches opens once everybody present has a map, and closes while a coin is out.

## Who decides
One browser keeps the state (`keeper`): the host, or if the window of the host is hidden the next one by id. All others send what they do (`do` notes) and show what the keeper tells (`quest`, `puz` notes). The whole state is known to everybody, so anyone can take over. It is saved in the walk of the host (`walk.quest`).

## Puzzles
A puzzle never needs more people than stand near it (`n`, counted live, hidden windows left out). The layout is fixed, only its tuning follows `n`, so joining and leaving in the middle breaks nothing.
| kind | one line | together |
|---|---|---|
| plates | press every plate down before the first comes up | more feet, quicker plates |
| scales | make both sides weigh the same | carry stones, or stand on it yourself |
| tilt | the floor tips where you stand: roll the ball into the hole | everybody's weight counts |
| pots | throw pebbles, break every pot | more pots |
| jar | fill the leaking jar until the coin floats up | more buckets, bigger jar |
| pictures | find the painted boards, set the dials | one looks, one turns |
| ball | push the big ball into the hollow | heavier ball |
| posts | cross without touching the ground | all have to arrive |
| keys | find the keys that jingle in the wind | more keys |
| heave | pull the rope when the weight swings towards you | pull at the same moment |
| freeze | walk while the flag is up, freeze when it drops | all have to arrive |
| gutters | turn the gutters until water reaches the wheel | more hands |
Each kind stands at four landmarks in four different layouts, so all 48 differ.

## What the research of 2026-12-28 changed
- Every puzzle is judged by one question of the makers of We Were Here: what will this make you say to each other? No answer, no puzzle.
- It Takes Two never repeats a main mechanic: the four puzzles of one round are of four different kinds ( 97 of 100 rounds; at the very end the last few that are left may repeat one ).
- Lara Croft and the Temple of Osiris fits its puzzles to the number of players while they play: here the layout stays and the tuning follows.
- A reward is a rise, a short silence, then the hit. A failure costs seconds and is funny, never a restart from nothing.
- One line of words when you come near, and the thing itself shows the rest: what can be pressed gives way, what is wrong tips, spills or clacks.

## When things get in each other's way
| What happens | What the game does |
|---|---|
| A coin is taken while others work at another landmark | Their puzzle stops where it is and keeps its state. They read who took it, a cloth goes over the drum, and the ring on the map shows the way home. Once the coin lies in the stone the puzzle goes on from there |
| Two puzzles are solved at once | Whoever takes a coin first is on. The other drum closes over its coin and opens again later: nothing has to be solved twice |
| Two hands reach for coins at the same moment | The keeper takes the first one, the other is told |
| The carrier leaves, loses the line or closes the page | The coin lies on the ground where they last stood on dry land. The ring on the map goes round it. Anybody can pick it up |
| The carrier hides the window | After 20 s others may take the coin from them |
| The carrier is slow or tired | 9 hands the coin to somebody close by |
| People leave or join in the middle of a puzzle | `n` follows at once. Whoever has left is not needed any more |
| Somebody joins late | Gets the whole state. Without a map of their own nobody travels, and the menu says who still needs one. Whoever had a map on this walk before still has it |
| Somebody stands far from everybody else | Only people within 70 m of a puzzle count for it |
| The host hides the window or goes | The next one by id keeps the state |
| The walk is closed with a coin out | It is saved: the host carries on carrying, a coin of a guest lies where it was |
| Two first maps at the same moment at two landmarks | Crosses are never put where anybody stands |
| Things of a new puzzle would appear around somebody | They become solid once that person has stepped out |
| The stone is turned by two people | The second pull finds the stone turned already |
| All 48 coins are home | 100 %. One can go on turning the stone for fun |

## The rules in code
- `src/quest/data.js` landmarks, grounds, kinds, how the next four are drawn. `src/quest/state.js` the rules, pure, tested by `node tools/quest/test.mjs`.
- `src/quest/index.js` ties it to the world and the network. `src/quest/kinds/*.js` one file per kind. `src/quest/props.js` what they are made of.
- A kind is `{ id, line, build( G ) }`; `G` is the ground (place, height, helpers, `s` = the shared state, plain JSON). It returns `{ keep( dt, who ), show( dt ), act( what, who ) }`: `keep` runs only at the keeper and returns true when solved, `show` runs everywhere and only reads `s`.

## How it sounds
The user's wish of 2026-12-29: every part one gets right sounds higher and higher until it is solved, on beats, and never like music.
- The ladder: `G.progress( id, k, of, x, y, z )` in ground.js. Each right part is one dry knock ( `stepUp`, wood and stone, gone in 45 ms ), a little more than an octave from first to last in even shares of the way, so it follows no scale. Several at once come one after the other, `BEAT` apart. `pitch` and `BEAT` at the top of ground.js are the numbers to turn.
- With every knock gold sparks fly there and the coin jumps in its drum, so the drum answers from afar. Losing a part is one dull `slip`.
- Solved: the knocks run on by themselves, closer and higher, then a third of a second of nothing, then the drum springs open.
- What each kind counts: plates down, pots broken, boards found and dials right ( a dial only tells once its board has been seen ), rings or bars the ball has passed, good pulls, cells the water has reached, ground the big ball has won, two metres of the way ( everybody their own ), how level the scales are, ninths of the jar, posts, keys.
- Sounds are made beforehand ( `ready` in index.js ), and a knock waits in the game and not in the mixer: it has twelve voices only.
- `solo.mjs` writes down every knock and fails when they do not climb, come too close together or could not be heard.

## Numbers to turn
- How long plates stay down: `stay` in kinds/plates.js. How much a bucket brings, how fast the jar leaks: kinds/jar.js. How much one pull lifts: `NEED`, how exact it must be: `OK` in kinds/heave.js. How long the flag is up and down: `GO`, `STOP` in kinds/freeze.js. How steep the floor tips: `MOST` in kinds/tilt.js.
- Everything is made for a walking pace of 4.5 m/s ( the default since 2026-12-28 ). Plates follow the pace, the posts have a landing help ( `kind` in kinds/posts.js ), the tipping floor slows the walker to 2.7 m/s.
- Gold about the carrier: `lips.w` in src/people/material.js ( light ), `Motes` in moments.js ( dust ).

## Things that are easy to get wrong
- A coin or a sign must never look like a face or an animal: draw all twelve ( `coinSheet` in props.js ) and look at them. The Sunken Mirror did at first.
- Beside a live puzzle E on nothing does nothing ( `ctx.quest.still` ), else people sit down on the ground in the middle of it.
- `start( G )` runs only at the keeper. Chance that all must agree on comes from `G.chance( k )`, never from `Math.random`.
- Restart the dev server after adding a kind: the list of files is read when it starts.

## Tests
With dev/net.vite.config.js ( 5195 ) and, for two people, the room server ( 8787 ). `zsh tools/quest/par.sh "solo.mjs jar:0" "roll.mjs" ..` runs several side by side; not more than three.
- `test.mjs` the rules, 200 hunts to 100 % ( 1 s ). `plans.mjs` every table of gutters has a way ( 1 s ). `roll.mjs` the rolling ones can be solved, quickly ( 30 s ).
- `solo.mjs kind:layout ..` one person plays them in the real game with real keys. `map.mjs` box, crosses, ring, turning, bench pointer. `look.mjs`, `above.mjs` pictures.
- `tools/net/quest.mjs 1` and `2` two browsers: everything in the table above. `tools/ui/photos.mjs` photographs. `tools/player/road.mjs` back onto the Drowned Road.
