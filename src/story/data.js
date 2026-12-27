// The words of the valley (docs/research/09-story-discovery.md, sections 3 and 6). Pure data.
// p: [x, z, side, offset] = beside the nearest path point. at: [x, z, facing or null] = near this spot. Every stone settles on the real ground when the game starts.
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

export const BANNED = /\b(god|gods|lord|heaven|hell|pray\w*|prayer|bless\w*|curse\w*|sacred|holy|soul|souls|spirit\w*|magic\w*|spell|spells|fate|destiny|luck\w*|eternal|forever|worship\w*|altar|shrine|temple|idol\w*|angel\w*|demon\w*|ghost\w*|wine|beer|song|sing\w*|music|dance|bell|bells|omen|prophe\w*|mother nature|goddess|heavenly|paradise|afterlife|rune|runes)\b/i;

