// 09-story-discovery.data.mjs - story content for Moving World. Pure data, no imports.
// World axes: +X east, +Z south, Y up, metres (same as 03-terrain-world). Azimuth: 0 = north, 90 = east.
// Re-snap every x,z to the final terrain. `p:[x,z,side,offset]` = beside the nearest path point; `at:[x,z,faceAz]` = exact.

export const STONES = [
  { id:'S01', place:'willow',  form:'low',  p:[-4,232,1,1.8],     text:'Sit first. The valley has been here a long while. It will wait for you.' },
  { id:'S02', place:'threeway',form:'way',  p:[125,-192,1,2.2],  text:'Left for the stair, right for the trees, straight on for the tower. There is no wrong road here, only longer ones.' },
  { id:'S03', place:'tower',   form:'wall', at:[313,-398,null],  text:'We built this to read the stars, so that no one would guess the way home. The way home is all they ever told us, and it was enough.' },
  { id:'S04', place:'tower',   form:'floor',at:[300,-401,180],    text:'When the light reaches this line, the water turns to the next field. No one is early and no one is late.' },
  { id:'S05', place:'tower',   form:'wall', at:[298,-393,190],    text:'One night of wind took the top of the tower. We meant to build it again, and then we noticed the view.' },
  { id:'S06', place:'stairtown',form:'way', p:[-130,-540,1,2.4],  text:'My father cut the first step and I cut the last. Neither of us was in a hurry.' },
  { id:'S07', place:'stairtown',form:'lintel',p:[-120,-740,1,2.6],text:'On the last morning we counted four hundred and six of us, and one was an hour old.' },
  { id:'S08', place:'stairtown',form:'channel',p:[-215,-764,-1,3.2],text:'The water for our gardens ran here for two hundred years. Put your hand in. The stone is still smooth.' },
  { id:'S09', place:'pine',    form:'low',  p:[-200,-860,1,2.2], text:'Rest here. The people who cut this stair had tired legs too.' },
  { id:'S10', place:'parting', form:'way',  at:[353,-851,null],   text:'Far below us a river bed lay dry, and there were children beside it. We raised this gate and never lowered it again.' },
  { id:'S11', place:'parting', form:'low',  p:[416,-822,1,2.0],   text:'There was not water enough for two valleys. But water cannot climb, and we can walk.' },
  { id:'S12', place:'cloud',   form:'low',  at:[-424,-1233,null], text:'On a clear day you can count eight hills from this seat. I have always been glad of the cloud.' },
  { id:'S13', place:'kite',    form:'low',  p:[-860,-600,-1,2.4],  text:'Wren\'s kite went up on the first warm wind and the tree kept it. We said we would fetch it down when the tree stopped growing.' },
  { id:'S14', place:'oak',     form:'way',  p:[-1010,110,-1,2.0],  text:'We sowed more than we needed, so that the bees would stay.' },
  { id:'S15', place:'house',   form:'lintel',at:[-1011,741,null], text:'The door is not locked. Wipe your feet, or do not. It was always that kind of house.' },
  { id:'S16', place:'house',   form:'low',  at:[-942,801,null],   text:'From here I watched the road at evening, until I could tell each of you by the way you walked.' },
  { id:'S17', place:'ember',   form:'lintel',at:[-421,692,null],  text:'Eat first. Sleep second. In the morning you may tell us your name, if you like.' },
  { id:'S18', place:'ember',   form:'low',  at:[-437,703,null],   text:'Take wood if you are cold. Leave wood if you are not.' },
  { id:'S19', place:'dock',    form:'low',  at:[443,896,null],    text:'The lake was small when I was small. We have both grown since.' },
  { id:'S20', place:'island',  form:'way',  at:[111,759,null],    text:'This was our road to the orchard, until the river came home and lay down on it. It is still a good road. Take your shoes off.' },
  { id:'S21', place:'island',  form:'low',  at:[99,983,null],     text:'One lamp is enough. It does not need to light the lake. It only needs to be seen from the other side.' },
  { id:'S22', place:'mill',    form:'wall', at:[720,407,null],    text:'The wheel stood still for eleven summers. The day the river came back we had no grain left, so we let it turn for the sound.' },
  { id:'S23', place:'cool',    form:'wall', at:[692,405,140],     text:'We kept the milk here, and in the hot weeks the children.' },
  { id:'S24', place:'ribs',    form:'low',  p:[1050,930,1,3.0],   text:'This was a sea before it was a field. We found one of its swimmers under the plough, and moved the field.' },
  { id:'S25', place:'mine',    form:'lintel',at:[1147,1079,null], text:'Mind your head. Mind your lamp. Mind the one who walks behind you.' },
  { id:'S26', place:'mine',    form:'wall', at:[1215,1120,0],     text:'The small ones learned their letters here on wet days. The spelling is theirs.' },
  { id:'S27', place:'elder',   form:'low',  p:[960,-300,1,3.0],   text:'It was old when our oldest road was new. We asked nothing of it but shade.' },
  { id:'S28', place:'garden',  form:'low',  at:[1104,-812,null],  text:'These will not open until after we are gone. I planted them facing the road, so that you would see them first.' },
  { id:'S29', place:'bridge',  form:'way',  p:[14,1289,-1,2.4],   text:'Four hundred and six crossed here, carrying chairs and kettles. Halfway over, we were met.' },
  { id:'S30', place:'bridge',  form:'low',  at:[-19,1326,null],   text:'We left the next stone empty. You may have something to say by now.' },
];

export const PAPERS = [ // ink on paper, plain English, in the House. Only four in the world.
  { id:'L1', where:'desk, under a river pebble', text:'To the people up the river. Our well has gone to mud, and the bed is dry from the bridge to the sea. We are not asking for anything. We only thought someone should know. Farwater, the ninth week without rain.' },
  { id:'L2', where:'desk, a draft with two lines crossed out', text:'To our neighbours at Farwater. Keep the small children back from the river bed on the first morning of next month. You will hear it before you see it. We will be walking behind the water, and we will bring our own chairs.' },
  { id:'L3', where:'pinned inside the door, old paper', text:'I was six when we left and I am seventy-one now. The stair has got longer. The wheel still turns. I have trimmed the lamps and counted the oaks. Someone should do this again next year. Wren' },
  { id:'L4', where:'kitchen table, new paper', text:'Gone on ahead to see to the lamps. Mind the low branch by the oak. The tea is in the tin and the kettle is still warm. No need to hurry.' },
];

export const PLACES = [ // [id, name, viewX, viewZ, extraEye, targetX, targetZ, topHeight]
  ['willow','Willow Bench',8,204,0,18,202,15], ['threeway','Three-Way Stone',130,-200,0,134,-203,2.2], ['tower','The Level Tower',296,-392,19,300,-400,46], ['stairtown','Stair Town',-120,-740,0,-112,-742,5],
  ['pine','Pine Ledge',-200,-860,0,-200,-860,12], ['parting','The Parting',356,-852,0,358,-856,3], ['cloud','Cloud Bench',-430,-1222,0,-430,-1236,1.2], ['kite','Kite Larch',-860,-600,0,-868,-612,16],
  ['oak','Swing Oak',-1184,66,0,-1190,60,14], ['house','The House',-1005,750,0,-1018,735,9], ['ember','Ember Court',-430,690,0,-436,700,5], ['dock','Birch Dock',430,906,0,424,908,1.5],
  ['island','Drowned Road and Orchard Island',95,972,0,95,985,8], ['bridge','Farwater Bridge',-10,1290,0,-10,1282,4], ['mill','Lily Mill',722,412,0,726,404,9], ['cool','The Cool Room',701,414,0,695,408,5],
  ['ribs','The Swimmer',1050,935,0,1050,950,13], ['mine','Lampstone Mine',1145,1076,0,1150,1085,4], ['elder','The Elder Tree',995,-290,0,1010,-300,96], ['garden','Grey Garden',1110,-800,0,1110,-880,16],
];
export const MARKERS = [['smokeEmber','Ember Court smoke',-436,700,45],['smokeHouse','House smoke',-1018,735,34],['kites','Farwater kites',60,2260,120]];

export const BENCHES = [ // [id, where, x, z, faceAz, extraEye, kind]. Rows marked * are already in 03-terrain-world 5.2, same numbers
  ['B01','Willow Bench *',-2,211,8,0,'bench'], ['B02','Under the lindens *',262,-338,205,0,'bench'], ['B03','Tower ledge *',296,-392,210,19,'wall'], ['B04','Pine Ledge *',-200,-868,120,0,'wall'],
  ['B05','Cloud chairs *',-430,-1236,0,0,'two chairs'], ['B06','Traverse turn',-672,-985,203,0,'rock'], ['B07','Kite Larch root *',-862,-598,215,0,'root'], ['B08','Swing Oak, west *',-1186,68,262,0,'swing'],
  ['B09','Evening bench *',-945,802,78,0,'bench'], ['B10','Honey bench *',-1200,846,285,0,'bench'], ['B11','Ember ring *',-436,684,40,0,'log'], ['B12','Birch Dock edge *',424,908,282,0,'edge'],
  ['B13','Orchard step',96,960,352,0,'step'], ['B14','Farwater Bridge parapet',-10,1290,178,0,'wall'], ['B15','Lily log *',676,490,40,0,'log'], ['B16','Cool Room ledge',694,407,135,0,'step'],
  ['B17','Vertebra *',1046,968,358,0,'bone'], ['B18','Shaft glade *',905,-196,291,0,'log'], ['B19','Elder root',985,-284,118,0,'root'], ['B20','Garden bench *',1110,-812,0,0,'bench'],
];

// Children's Wall: one drawn thing per sign, only plants and objects. Polylines in a unit box, y down.
export const WALL = {
  a:['apple',[[.5,.3],[.3,.26],[.16,.45],[.22,.72],[.4,.86],[.5,.82],[.6,.86],[.78,.72],[.84,.45],[.7,.26],[.5,.3]],[[.5,.3],[.55,.12]]], e:['egg',[[.5,.12],[.3,.34],[.24,.6],[.36,.82],[.5,.88],[.64,.82],[.76,.6],[.7,.34],[.5,.12]]],
  i:['ivy',[[.5,.92],[.5,.42]],[[.5,.74],[.24,.8],[.14,.6],[.3,.46],[.36,.28],[.5,.12],[.64,.28],[.7,.46],[.86,.6],[.76,.8],[.5,.74]]], o:['oar',[[.2,.85],[.62,.38]],[[.56,.34],[.8,.12],[.9,.22],[.67,.45],[.56,.34]]], u:['up',[[.3,.9],[.3,.1]],[[.7,.9],[.7,.1]],[[.3,.25],[.7,.25]],[[.3,.45],[.7,.45]],[[.3,.65],[.7,.65]]],
  b:['boat',[[.1,.6],[.22,.82],[.78,.82],[.9,.6],[.1,.6]],[[.45,.6],[.45,.14],[.76,.5],[.45,.5]]], ch:['chair',[[.3,.1],[.3,.9]],[[.3,.55],[.72,.55],[.72,.9]],[[.3,.25],[.36,.25]]], d:['door',[[.25,.9],[.25,.2],[.4,.1],[.6,.1],[.75,.2],[.75,.9],[.25,.9]],[[.62,.52],[.66,.52]]],
  f:['fire',[[.5,.08],[.36,.36],[.24,.56],[.3,.78],[.5,.88],[.7,.78],[.76,.56],[.62,.4],[.5,.08]]], g:['gate',[[.12,.9],[.12,.2]],[[.88,.9],[.88,.2]],[[.12,.35],[.88,.35]],[[.12,.72],[.88,.72]]], h:['house',[[.15,.45],[.5,.12],[.85,.45]],[[.24,.45],[.24,.88],[.76,.88],[.76,.45]]],
  j:['jug',[[.36,.14],[.4,.32],[.26,.52],[.3,.84],[.66,.84],[.7,.52],[.56,.32],[.6,.14],[.36,.14]],[[.6,.24],[.84,.3],[.8,.52],[.69,.56]]], k:['kettle',[[.24,.5],[.2,.82],[.72,.82],[.68,.5],[.24,.5]],[[.7,.62],[.9,.44]],[[.28,.48],[.34,.2],[.58,.2],[.64,.48]]], l:['lamp',[[.34,.36],[.34,.8],[.66,.8],[.66,.36],[.34,.36]],[[.38,.34],[.5,.12],[.62,.34]],[[.5,.68],[.5,.5]]],
  m:['mill wheel',[[0.50,0.20],[0.61,0.22],[0.71,0.29],[0.78,0.39],[0.80,0.50],[0.78,0.61],[0.71,0.71],[0.61,0.78],[0.50,0.80],[0.39,0.78],[0.29,0.71],[0.22,0.61],[0.20,0.50],[0.22,0.39],[0.29,0.29],[0.39,0.22],[0.50,0.20]],[[0.50,0.43],[0.55,0.45],[0.57,0.50],[0.55,0.55],[0.50,0.57],[0.45,0.55],[0.43,0.50],[0.45,0.45],[0.50,0.43]],[[0.50,0.20],[0.55,0.07]],[[0.66,0.25],[0.77,0.17]],[[0.77,0.38],[0.91,0.37]],[[0.80,0.54],[0.92,0.61]],[[0.73,0.70],[0.79,0.82]],[[0.58,0.79],[0.57,0.92]],[[0.42,0.79],[0.33,0.90]],[[0.27,0.70],[0.14,0.74]],[[0.20,0.54],[0.07,0.51]],[[0.23,0.38],[0.13,0.28]],[[0.34,0.25],[0.31,0.11]]], n:['needle',[[.14,.86],[.78,.22],[.88,.12]],[[.78,.22],[.7,.2],[.66,.32]]], ng:['ring',[[.5,.3],[.7,.38],[.78,.6],[.7,.8],[.5,.88],[.3,.8],[.22,.6],[.3,.38],[.5,.3]]],
  p:['pear',[[.5,.2],[.38,.36],[.26,.62],[.34,.84],[.5,.9],[.66,.84],[.74,.62],[.62,.36],[.5,.2]],[[.5,.2],[.58,.06]]], r:['road',[[.1,.9],[.44,.5],[.4,.3],[.52,.12]],[[.6,.9],[.66,.52],[.54,.3],[.6,.12]]], s:['stair',[[.1,.88],[.1,.7],[.35,.7],[.35,.5],[.6,.5],[.6,.3],[.88,.3],[.88,.12]]],
  sh:['shoe',[[.16,.3],[.16,.78],[.86,.78],[.82,.6],[.52,.5],[.4,.28],[.16,.3]]], t:['tower',[[.3,.9],[.36,.24],[.5,.12],[.6,.3],[.66,.26],[.7,.9],[.3,.9]]], th:['thread',[[.28,.16],[.72,.16]],[[.28,.84],[.72,.84]],[[.36,.16],[.36,.84]],[[.64,.16],[.64,.84]],[[.36,.34],[.64,.42]],[[.36,.54],[.64,.62]]],
  v:['valley',[[.08,.3],[.3,.5],[.5,.82],[.7,.5],[.92,.24]]], w:['water',[[.1,.36],[.3,.26],[.5,.36],[.7,.46],[.9,.36]],[[.1,.62],[.3,.52],[.5,.62],[.7,.72],[.9,.62]]], y:['yoke',[[.08,.4],[.3,.28],[.7,.28],[.92,.4]],[[.2,.36],[.2,.76]],[[.8,.36],[.8,.76]]], z:['zigzag path',[[.16,.88],[.8,.72],[.2,.5],[.76,.34],[.3,.14]]],
};
// Small knee-high milestones carry one number only: calls (1 call = 100 m of path) to Farwater Bridge. Fixed values for the named places:
export const CALLS = { willow:20, threeway:24, tower:33, stairtown:32, pine:34, parting:35, cloud:42, kite:38, oak:34, house:25, ember:18, dock:8, island:15, bridge:0, mill:13, cool:16, ribs:14, mine:16, elder:22, garden:28 };
export const LEAT = [ [355,-856],[292,-847],[213,-846],[135,-842],[59,-822],[-20,-823],[-87,-811],[-161,-789],[-210,-763] ];   // dry channel, y 77.4 -> 76.2, 0.2 % fall, follows the real contour
export const DROWNED_ROAD = { north: [ [111,764],[102,955] ], south: [ [92,1020],[60,1203] ], top: 13.90, halfWidth: 1.1, batter: 1.6 }; // bed = max( bed, top - batter * max( 0, dist - halfWidth ) )
export const BANNED = /\b(god|gods|lord|heaven|hell|pray\w*|prayer|bless\w*|curse\w*|sacred|holy|soul|souls|spirit\w*|magic\w*|spell|spells|fate|destiny|luck\w*|eternal|forever|worship\w*|altar|shrine|temple|idol\w*|angel\w*|demon\w*|ghost\w*|wine|beer|song|sing\w*|music|dance|bell|bells|omen|prophe\w*|mother nature|goddess|heavenly|paradise|afterlife|rune|runes)\b/i;

// Small unexpected things. `dur` = run by Quiet (one at a time). No `dur` = placed in the world, always there. pri 1 = first build.
// biomes ids as in 03-terrain-world; 'ember' = the Ember Court pocket (inside 110 m of -430,690).
export const DELIGHTS = [
  { id:'deer',       pri:1, biomes:['down','lawn','hollow','lake'], dur:22, w:1.6 },
  { id:'fireflies',  pri:1, biomes:['ember','lily','hollow','lake'], seated:20, dur:60, cool:300, w:2.5 },
  { id:'lapleaf',    pri:1, biomes:['lawn','hollow','lake','ember'], seated:25, dur:20, w:2 },
  { id:'butterfly',  pri:2, biomes:['down','lawn','amber','grey'], seated:16, dur:24, w:2 },
  { id:'seeds',      pri:1, biomes:['down','amber','hearth'], dur:14 },
  { id:'cloudshadow',pri:1, biomes:['down','amber','canola','cloud'], dur:40 },
  { id:'heron',      pri:2, biomes:['lake','lily'], dur:16, cool:900 },
  { id:'kingfisher', pri:2, biomes:['lake','lily'], dur:5, w:.7 },
  { id:'ducklings',  pri:2, biomes:['lake'], dur:45, cool:900 },
  { id:'fishrings',  pri:1, biomes:['lake','lily','grey'], maxSpeed:.3, dur:8, cool:180 },
  { id:'swifts',     pri:1, biomes:['hearth','canola','stair'], dur:25 },
  { id:'hare',       pri:2, biomes:['down','canola','bone','hearth'], dur:12 },
  { id:'sunshower',  pri:2, biomes:['stair','lawn','lake','down'], dur:75, cool:1500, w:.6 },
  { id:'wisp',       pri:1, biomes:['cloud','stair','grey'], dur:22 },
  { id:'owl',        pri:3, biomes:['hollow'], at:[1010,-300,45], maxSpeed:.3, dur:10, cool:900 },
  { id:'woodpecker', pri:1, biomes:['hollow','lawn','lake'], dur:12 },
  { id:'thread',     pri:3, biomes:['hollow','grey'], dur:12 },
  { id:'geese',      pri:2, biomes:['cloud','amber','hearth','bone'], dur:45, cool:900 },
  { id:'bee',        pri:1, biomes:['canola','grey','down'], dur:12 },
  { id:'gust',       pri:1, biomes:['ember','down','lawn','amber','canola','hearth','bone'], dur:16, cool:240, w:1.4 },
  { id:'boats', pri:1 }, { id:'kitetree', pri:1 }, { id:'kitesfar', pri:1 }, { id:'heightmarks', pri:1 }, { id:'warmkettle', pri:1 }, { id:'beamclock', pri:1 }, { id:'swing', pri:2 },
  { id:'cairn', pri:2 }, { id:'surfbones', pri:1 }, { id:'drownedfish', pri:2 }, { id:'darkeyes', pri:1 }, { id:'ownstone', pri:2 }, { id:'skipstone', pri:3 }, { id:'wetprints', pri:2 }, { id:'drywalk', pri:1 }, { id:'housewindow', pri:1 },
];
