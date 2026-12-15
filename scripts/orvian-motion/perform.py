# Blender 5.2, same sculpt as guide.py. Angles in degrees, camera looking down -Z.
import sys, os
sys.dont_write_bytecode=True
sys.path.insert(0,os.path.dirname(os.path.realpath(__file__)))
from guide import *

# Art direction and target texel sizes at typical screen densities.
sizes={'wave':480, 'lookout':480, 'flight':480, 'camera':480, 'compass':480,
       'journal':448, 'summit':240, 'tools':240, 'launch':320, 'shield':384,'luggage':384,'surprise':320}
blue=mat('Ocean','2552bd',.33)
navy=mat('Midnight','172843')
glass=mat('Aqua glass','33c3ee',.20)
sea=mat('Lagoon','00ac99')
ivory=mat('Porcelain','fffaea')
coral=mat('Candy','ff5645')
orange=mat('Copper','fd8c3b')
s.render.image_settings.compression=12
s.cycles.samples=12 if test else 28
s.cycles.max_bounces=6
s.cycles.diffuse_bounces=3
s.view_settings.exposure=-.35
# Extra shine on the eyes. Anchored to each eye so it disappears with a blink.
b.context.view_layer.update()
for d,(x,y,z) in zip(dots,[(267,273,136),(355,284,155)]):
 ball('Catchlight',(x-4,y-10,z+10),(3.3,4.6,2.1),ivory,d)
# Articulate both boots for takeoff, landing and counterbalance.
boots=[]
for xx in [268,413]:
 boot=pivot('Ankle',(xx,666,0))
 boots.append(boot)
 for ob in list(s.objects):
  if ob.parent or not ob.name.startswith(('Boot','Toe','Lace','Cuff','Sole')):continue
  loc=ob.data.splines[0].bezier_points[1].co.x if ob.type=='CURVE' else ob.location.x
  if (loc<-.25)==(xx==268):
   ob.parent=boot;ob.matrix_parent_inverse=boot.matrix_world.inverted()

def bell(t,c,w):
 return smooth(c-w,c,t)-smooth(c,c+w,t)
def arc(t,a,b):
 u=min(1,max(0,(t-a)/(b-a)))
 return 4*u*(1-u)
def interval(t,a,b,c,d):
 return smooth(a,b,t)-smooth(c,d,t)
def size(ob,k):ob.scale=(max(.0001,k),)*3
def hide(ob,state=True):
 ob.hide_render=state
 for kid in ob.children:hide(kid,state)
def disk(name,x,y,z,r,depth,color,parent):
 b.ops.mesh.primitive_cylinder_add(vertices=72,radius=r/100,depth=depth/100)
 ob=item(b.context.object,name,(x,y,z),color,parent)
 roundoff(ob,min(depth*.38,r*.19))
 return ob
def star(x,y,z,r,color,parent):
 return panel('Glimmer',[(x+(r if i%2==0 else r*.36)*cos(i*pi/4),y+(r if i%2==0 else r*.36)*sin(i*pi/4)) for i in range(8)],z,r*.36,r*.09,color,parent)
def rocker(parent,x,y,z,c):
 ob=pivot('Gear',(x,y,z),parent)
 for i in range(8):
  a=i*pi/4
  box('Tooth',(x+81*cos(a),y-81*sin(a),z),(38,39,35),9,c,ob,45*i)
 for radius,depth,offset,paint in [(77,45,0,c),(49,16,25,navy),(32,21,36,ivory),(16,6,48,glass)]:
  disk('Cog',x,y,z+offset,radius,depth,paint,ob)
 return ob
# Each accessory has its own pivot. Group movable props for switching between scenes.
props={name:pivot(name,(360,360,0),body) for name in sizes}
# Grip targets live in the accessory's own coordinate system, including nested
# handles. Apply the same transform as the mesh, up to but excluding Body.
def grip(prop,x,y,z,angle,side):
 point=xyz(x,y,z)
 while prop!=body:
  point=prop.matrix_basis @ (point-rest[prop])
  angle+=prop.rotation_euler.z*180/pi
  prop=prop.parent
 (reachL if side<0 else reachR)(360+100*point.x,360-100*point.y,100*point.z,angle)

def arm(which):
 # A curved sleeve anchored in the shoulder and ending in a rounded mitten.
 root=pivot('Arm',(360,360,0),body)
 curve=tube('Forearm',[(300,430,110,.89),(370,460,174),(420,470,222,.93)],32,hand,root,False)
 palm=pivot('Palm',(360,360,0),root)
 ball('Hand',(360,360,0),(39,45,34),hand,palm)
 ball('Thumb',(360-which*29,364,18),(17,24,19),hand,palm,which*22)
 def reach(x,y,z,angle,elbow=None):
  shoulder=(357+which*136,422,100)
  if elbow is None:elbow=((shoulder[0]+x)/2+which*28,(y+422)*.5+39,(z+100)*.5+25)
  for joint,point in zip(curve.data.splines[0].bezier_points,[shoulder,elbow,(x,y,z)]):
   joint.co=xyz(*point)
  palm.location=xyz(x,y,z)
  palm.rotation_euler.z=radians(angle)
 return root,reach
left,reachL=arm(-1)
right,reachR=arm(1)
# A pair of the app's navy binoculars. Thick glass and angled reflection accents.
scope=pivot('Binoculars',(320,414,255),props['lookout'])
box('Bridge',(320,408,253),(134,49,33),15,navy,scope)
for x in (260,380):
 for radius,depth,z,mt in [(53,85,230,navy),(60,33,281,blue),(51,15,300,ivory),(43,9,308,glass),(33,12,313,navy)]:
  disk('Lens',x,414,z,radius,depth,mt,scope)
 ball('Lens glint',(x-12,400,321),(10,12,3),ivory,scope)
 ball('Lens glint',(x+4,391,320),(4,4,2),ivory,scope)
# A small folded paper glider.
plane=pivot('Glider',(360,360,0),props['flight'])
panel('Top wing',[(282,314),(454,338),(309,364)],0,10,3,ivory,plane)
panel('Bottom wing',[(308,364),(454,338),(333,419)],2,9,4,glass,plane)
panel('Fold',[(274,377),(454,338),(314,366)],8,8,3,blue,plane)
paperTrail=[ball('Wake',(360,360,0),(9,9,8),ivory,props['flight']) for i in range(6)]
# Vintage travel camera with a moving shutter.
cam=pivot('Camera',(319,451,226),props['camera'])
box('Case',(319,451,226),(250,148,79),28,sea,cam)
box('Metal top',(319,408,234),(249,54,83),18,ivory,cam)
box('Shutter',(243,374,240),(36,20,22),8,coral,cam)
box('Flash',(395,407,280),(50,27,16),8,glass,cam)
lens=pivot('Objective',(315,459,282),cam)
for radius,depth,z,paint in [(66,38,279,navy),(54,28,301,ivory),(44,14,317,blue),(32,12,326,navy),(18,10,332,glass)]:
 disk('Camera lens',315,459,z,radius,depth,paint,lens)
ball('Reflection',(301,444,340),(9,11,4),ivory,lens)
flash=pivot('Flash burst',(395,395,320),cam)
for x,y,r,paint in [(403,387,74,ivory),(474,344,28,gold),(413,295,16,ivory)]:star(x,y,322,r,paint,flash)
# Discovery pennant. The entire pole and mitten follow the same wrist pivot.
# Retain the asset key so an OTA can replace old cached atlas banks safely.
pole=pivot('Pennant grip',(520,440,225),props['compass'])
box('Hiking pole',(520,370,225),(16,276,16),8,navy,pole)
ball('Tip',(520,233,225),(15,15,15),gold,pole)
box('Grip',(520,440,225),(24,94,24),10,orange,pole)
panel('Pennant',[(520,249),(649,258),(619,304),(648,346),(520,338)],225,14,6,coral,pole)
star(573,297,237,30,ivory,pole)
for y in (258,329):box('Loop',(520,y,226),(23,13,22),5,ivory,pole)
# Travel journal, stitched spine and a giant pencil.
book=props['journal']
box('Notebook',(292,447,187),(220,211,24),12,sea,book,-5)
box('Page',(296,441,203),(192,190,15),7,ivory,book,-5)
for n in range(5):box('Binding',(201-n*3,371+n*31,211),(36,10,18),5,navy,book,-5)
for n in range(3):box('Lined paper',(298,399+n*36,213),(124,5,4),2,glass,book,-5)
pencil=pivot('Pencil',(360,360,0),book)
box('Pencil shaft',(360,233,0),(43,179,47),11,gold,pencil)
box('Ferrule',(360,164,0),(48,25,51),8,blue,pencil)
box('Rubber',(360,133,0),(42,43,46),13,coral,pencil)
panel('Wood',[(338,318),(382,318),(360,360)],0,34,6,cream,pencil)
panel('Graphite',[(351,344),(369,344),(360,363)],1,16,3,navy,pencil)
scribble=tube('Signature',[(243,475,226),(271,446,226),(260,481,226),(295,456,226),(309,474,226),(342,465,226)],5,blue,book,False)
# Celebrate on arrival.
party=[]
for i in range(15):
 holder=pivot('Confetti',(360,360,0),props['summit'])
 paint=[blue,coral,sea,gold,glass][i%5]
 if i%3:box('Streamer',(360,360,0),(16,42,9),4,paint,holder,i*23)
 else:star(360,360,0,26,paint,holder)
 party.append(holder)
cog=rocker(props['tools'],307,458,229,blue)
pinion=rocker(props['tools'],461,364,178,gold)
# Rocket on the update card
rocket=pivot('Post rocket',(360,360,0),props['launch'])
ball('Hull',(360,360,0),(62,113,58),ivory,rocket)
ball('Nose',(360,292,0),(53,58,48),coral,rocket)
for m in [-1,1]:
 ball('Fin',(360+55*m,423,0),(21,50,27),coral,rocket,21*m)
disk('Porthole',360,354,57,34,15,blue,rocket)
disk('Window',360,354,66,24,10,glass,rocket)
thrust=ball('Jet',(360,480,0),(28,61,24),gold,rocket)
# Permissions: a shield and dimensional check.
badge=pivot('Trust badge',(324,439,214),props['shield'])
for factor,paint,z in [(1,blue,216),(.86,sea,239)]:
 panel('Enamel',[(324+x*factor,439+y*factor) for x,y in [(-105,-70),(0,-111),(105,-70),(99,19),(75,71),(0,121),(-75,71),(-99,19)]],z,28,12,paint,badge)
check=tube('Check',[(275,431,269),(312,466,269),(374,397,269)],14,ivory,badge,False)
# Violet cabin suitcase, telescopic handle and boarding pass.
lavender=mat('Violet','8150df')
violet=mat('Trim','5333a9')
luggage=pivot('Cabin bag',(251,627,230),props['luggage'])
for x in (160,340):
 disk('Wheel',x,641,224,24,34,navy,luggage)
 disk('Hub',x,641,248,10,15,ivory,luggage)
handle=pivot('Trolley handle',(248,339,199),luggage)
for x in (196,300):
 box('Stem',(x,345,191),(15,178,25),7,ivory,handle)
box('Grip',(248,258,193),(133,32,36),14,violet,handle)
box('Carry-on',(247,484,217),(268,294,87),42,lavender,luggage)
for x in (163,205,247,289,331):
 box('Flute',(x,496,263),(21,190,22),10,violet,luggage)
ticket=pivot('Boarding pass',(181,392,292),luggage)
box('Paper',(181,392,289),(87,119,12),6,ivory,ticket)
box('Boarding',(181,345,297),(87,26,9),4,coral,ticket)
for x in range(157,214,9):box('Code',(x,430,297),(5,21,7),2,navy,ticket)
disk('Stamp',181,390,297,20,11,glass,ticket)
ticket.rotation_euler.z=.28
# A ribbon opens on the release notes.
gift=props['surprise']
box('Present',(319,480,207),(212,127,121),26,blue,gift)
box('Wrap',(319,480,207),(43,128,133),14,gold,gift)
lid=pivot('Lid',(319,401,207),gift)
box('Lid',(319,401,209),(237,51,134),17,glass,lid)
box('Ribbon',(319,401,213),(44,52,139),9,gold,lid)
for sign in [-1,1]:
 tube('Bow',[(319,378,213),(319+sign*53,352,213),(319+sign*45,331,213),(319,378,213)],11,gold,lid)
twinkles=[]
for i in range(4):
 obj=pivot('Glint',(360,360,0),gift)
 star(360,360,0,23,ivory if i%2 else gold,obj)
 twinkles.append(obj)

rest={o:o.location.copy() for o in s.objects if o.type=="EMPTY"}

def scene(name):
 for k,p in props.items():hide(p,k!=name)
 mapped=name in ('wave','flight','compass','summit','launch')
 hide(chart,not mapped)
 for ob in chart.children:
  if ob.name.startswith(('Left hand','Right arm','Thumb')):hide(ob)
 hide(right,False)
 hide(left,False)
 hide(spark,name in ('summit','camera','lookout','launch','flight'))
 s.camera.data.ortho_scale={'summit':8.65,'launch':8.25,'flight':8.24,'wave':7.98,'compass':8.03}.get(name,7.77)
 s.camera.location.y=.26 if name=='summit' else 0
 res=336 if test else sizes[name]
 s.render.resolution_x=res;s.render.resolution_y=res

def act(name,frame):
 t=frame/60
 a=interval(t,.02,.31,.69,.99)
 bounce=bell(t,.28,.12)-.6*bell(t,.74,.14)
 cycle=sin(2*pi*t)
 swing=sin(4*pi*t)
 up=bell(t,.5,.48)
 turn=lean=nod=mx=my=dx=dy=0
 by=3*cycle
 blink=bell(t,.12,.069)+bell(t,.895,.072)
 capY=-3*swing
 for boot,x in zip(boots,(268,413)):
  boot.location=xyz(x,666,0)
  boot.rotation_euler.z=0
 if name=='wave':
  # Raise the elbow first, then flick the wrist. The other hand grips the map.
  w=interval(t,.16,.3,.7,.84)*sin((t-.22)*pi*7)
  lean=4*a
  turn=9*a
  mx=20*a;my=-9*a
  dy=33+6*a;dx=-23
  reachR(485+85*a+44*w,461-200*a+12*w*w,202-18*a,-12-28*w,(529+11*a,483-99*a,151))
  capY-=9*bounce
 elif name=='lookout':
  turn=16*swing*a;lean=3*a*cycle;nod=-5*a
  sy=422-134*a+6*bounce
  scope.location=xyz(320,sy,255)
  grip(scope,184,424,282,3,-1)
  grip(scope,456,424,282,-10,1)
  capY-=17*a
 elif name=='flight':
  def glide(u):
   return 49+609*u,383-198*sin(pi*u)-108*u,338+45*sin(pi*u)
  u=smooth(.05,.95,t)
  plane.location=xyz(*glide(u))
  plane.rotation_euler=(.15,.23*cycle,radians(62-118*u))
  size(plane,interval(t,.035,.21,.79,.96)*.83)
  for i,p in enumerate(paperTrail):
   v=u-.059*(i+1)
   p.location=xyz(*glide(v))
   size(p,.092*(1-i*.105)*interval(t,.14,.28,.8,.96)*smooth(.02,.12,v))
  mx=(u-.4)*58*a;my=-17*a
  turn=17*(2*u-1)*a;lean=4*cycle*a;dy=27*a
  nod=-6*a
 elif name=='camera':
  click=bell(t,.55,.095)
  flashBurst=bell(t,.58,.101)
  cy=440-76*a+10*click
  cam.location=xyz(319,cy,226)
  grip(cam,180,465,262,-4,-1)
  grip(cam,459,455,261,14,1)
  lens.location=xyz(315,459,282+25*a-20*click)
  size(flash,flashBurst)
  turn=7*a;nod=3*click;blink+=click
  my=-4*a;lean=-3*a
 elif name=='compass':
  salute=sin(4*pi*t)*a
  dx=-18;dy=31-9*a
  pole.location=xyz(516+16*a,446-64*a+7*swing,228)
  pole.rotation_euler.z=radians(3+8*salute)
  grip(pole,524,440,252,6,1)
  mx=12*a;my=-6*a;lean=-2.5*cycle;turn=3*cycle
 elif name=='journal':
  u=smooth(.12,.7,t)
  x=240+104*u
  y=471-18*sin(6*pi*u)-34*bell(t,.82,.16)
  ang=51+6*swing
  pencil.location=xyz(x,y,220+23*bell(t,.82,.16))
  pencil.rotation_euler.x=.30
  pencil.rotation_euler.z=radians(-ang)
  grip(pencil,386,246,26,65,1)
  grip(book,173,466,216,-7,-1)
  scribble.data.bevel_factor_end=max(.0001,u*(1-smooth(.84,.99,t)))
  lean=3*cycle;mx=(u-.5)*37*a;my=12*a;nod=3*a
 elif name=='summit':
  air=arc(t,.21,.76)
  land=bell(t,.81,.1)
  by=11*bell(t,.15,.07)-95*air+19*land
  lean=6*sin(pi*t)*air;turn=-10*air
  for boot,x,side in zip(boots,(268,413),(-1,1)):
   boot.location=xyz(x+side*12*air,666-(84+side*13)*air,0)
   boot.rotation_euler.z=-.24*air*side
  capY-=14*air-6*land
  dy=-22*air;my=-8*air
  for i,o in enumerate(party):
   side=1 if i%2 else -1
   u=max(0,min(1,(t-.19-(i%4)*.04)/.69))
   o.location=xyz(349+side*(220+((i*77)%88+49)*u),410-(247+(i*47)%177)*4*u*(1-u)+u*141,340 if i%3 else -120)
   o.rotation_euler=(u*pi*2,i*.3,u*7+i)
   size(o,1.16*min(smooth(0,.21,u),1-smooth(.62,1,u)))
 elif name=='tools':
  rotate=90*smooth(.04,.48,t)+90*smooth(.48,.96,t)
  cog.rotation_euler.z=radians(rotate)
  pinion.rotation_euler.z=radians(22.5-rotate)
  reachL(202,449+13*swing,254,-8)
  reachR(511-9*swing,450-7*cycle,211,17)
  mx=23*a;lean=-4*swing;my=6*cycle
 elif name=='launch':
  u=smooth(.2,.85,t)
  rocket.location=xyz(504+93*u+4*sin(28*t),488-415*u,243)
  rocket.rotation_euler.z=-.1-.28*u
  thrust.scale.y=.33+abs(sin(18*t))*.49
  size(rocket,.86*interval(t,.01,.2,.63,.81))
  lean=5*a;turn=10*a;mx=33*a;my=-19*u*a
  capY-=10*a;dy=13*a
 elif name=='luggage':
  size(luggage,.80)
  gripTravel=28+17*cycle
  handle.location=xyz(248,339+gripTravel,199)
  luggage.rotation_euler.z=.075*swing
  grip(handle,215,258,217,-12,-1)
  grip(luggage,390,435,245,25,1)
  ticket.rotation_euler.z=.28+.18*cycle
  turn=6*cycle;lean=-3*cycle;my=8*a
 elif name=='surprise':
  lid.location=xyz(319-124*a,401-66*a-14*bounce,207)
  lid.rotation_euler.z=.39*a
  grip(lid,196,401,246,-9,-1)
  reachR(442,493,240,29)
  for i,ob in enumerate(twinkles):
   u=t-.041*i
   ob.location=xyz(224+65*i,423-170*u-53*(i%2),300)
   ob.rotation_euler.z=u*3
   size(ob,interval(u,.09,.28,.45,.66)*1.35)
  turn=-9*a;lean=3*a;my=-8*a
 elif name=='shield':
  nod=6*swing*a;lean=2*cycle
  badge.rotation_euler.y=.37*cycle
  grip(badge,439,458,240,13,1)
  grip(badge,209,453,240,2,-1)
  check.data.bevel_factor_end=max(.001,1-interval(t,.03,.18,.25,.66))
  capY+=11*swing*a
 body.rotation_euler=(radians(nod),radians(turn),radians(lean))
 body.location=xyz(355,580+by,0)
 chart.location=xyz(312+dx,478+dy,202)
 chart.rotation_euler.z=radians(-3*cycle+.2*lean)
 if name in ('wave','flight','compass','summit','launch'):
  grip(chart,133,449,222,-9,-1)
  if name not in ('wave','compass'):grip(chart,446,468,225,20,1)
 face.location=xyz(350+mx,305+my,8+.15*abs(mx))
 for eye in dots:eye.scale.y=.27*max(.09,1-.91*blink)
 cap.location=xyz(350,210+capY,0)
 cap.rotation_euler=(radians(-16-3*a),0,radians(-8+1.9*swing))
 pack.rotation_euler.z=radians(-2.6*swing-.35*lean)
 size(spark,.66+.28*a+.14*swing)
 spark.rotation_euler.z=radians(-8*cycle)
 spark.location=xyz(123,155-11*a,150)

if __name__=='__main__':
 for name in (args[2:] if len(args)>2 else sizes):
  scene(name)
  for f in ([0,20,33,43] if test else range(60)):
   act(name,f)
   render(name+str(f).zfill(2))
