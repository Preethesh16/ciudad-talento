"""Draw an original pixel atlas from the local OpenStreetMap geographic extracts."""
import json
import math
import random
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

def mercator(lat):
    return math.asinh(math.tan(math.radians(lat)))

def draw_city(source, target):
    raw = json.loads(Path(source).read_text())
    south, west, north, east = raw['bounds']
    width = 1450 if east-west > .25 else 880
    height = round(width * (mercator(north)-mercator(south)) / math.radians(east-west))
    rng = random.Random(11831)
    def project(point):
        lon, lat = (v/100000 for v in point)
        return (round((lon-west)/(east-west)*width), round((mercator(north)-mercator(lat))/(mercator(north)-mercator(south))*height))
    shapes = {}
    for kind, ways in raw['features'].items():
        paths = []
        for way in ways:
            line = []
            for point in [*way,None]:
                if point is None:
                    if len(line)>1: paths.append(line)
                    line=[]
                else:
                    xy=project(point)
                    if not line or xy!=line[-1]:line.append(xy)
        shapes[kind]=paths
    img=Image.new('RGB',(width,height),'#b5c695')
    d=ImageDraw.Draw(img)
    for _ in range(width*height//29):
        x,y=rng.randrange(width),rng.randrange(height)
        d.line((x,y,x+rng.randrange(1,4),y),fill=rng.choice(['#afc18e','#c2cea1','#aaba8c','#c9d1a6']))
    blocked=Image.new('L',img.size); mask=ImageDraw.Draw(blocked)
    trees=Image.new('L',img.size); forests=ImageDraw.Draw(trees)
    for kind,color in [('grassland','#98b982'),('wood','#7eab78'),('park','#8eb77d'),('water','#68aeb1')]:
        for line in shapes.get(kind,[]):
            if len(line)<4 or line[0]!=line[-1]:continue
            d.polygon(line,fill=color,outline='#609d94' if kind=='water' else '#82a775')
            mask.polygon(line,fill=255)
            if kind!='water':forests.polygon(line,fill=255)
    widths={'tertiary':2,'secondary':3,'primary':4,'trunk':5,'motorway':6}
    for kind,w in widths.items():
        for line in shapes.get(kind,[]):
            d.line(line,fill='#9b9986',width=w+2)
            mask.line(line,fill=255,width=w+5)
    for kind,w in widths.items():
        for line in shapes.get(kind,[]):
            d.line(line,fill='#f4e2bc' if w<4 else '#f6ce93',width=w)
    for line in shapes.get('subway',[]):
        d.line(line,fill='#8e838b',width=2)
        mask.line(line,fill=255,width=5)
    # Buildings are illustrative. Only the mapped roads, water, green space and labelled pins carry geographic meaning.
    obstacle=blocked.load()
    palettes=[('#ead8a7','#cfb985','#ad976e'),('#deaa85','#bb896d','#986f5c'),
              ('#c0bdcd','#aaa6b8','#827e91'),('#c2d5c4','#9baeaa','#829391'),
              ('#d9bd98','#bb9979','#9e846e'),('#9ab7bb','#819da5','#627f8b')]
    for y in range(8,height-8,11):
        for x in range(3,width-15,14):
            bx=x+rng.randint(-2,2); by=y+rng.randint(-2,2)
            bw=rng.randint(6,12); roof=rng.randint(3,6); wall=rng.randint(3,8)
            if rng.random()<.17 or any(obstacle[i,j] for i in range(bx,bx+bw+2,2) for j in range(by-4,by+7,2)):continue
            top,front,side=rng.choice(palettes)
            yy=by-wall
            d.rectangle((bx+2,by+1,bx+bw+3,by+3),fill='#99a780')
            d.rectangle((bx,yy,bx+bw,by),fill='#777f70')
            d.rectangle((bx+1,yy+1,bx+bw-3,by-1),fill=front)
            d.rectangle((bx+bw-2,yy+1,bx+bw-1,by-1),fill=side)
            d.rectangle((bx,yy-roof,bx+bw,yy),fill='#869080')
            d.rectangle((bx+1,yy-roof+1,bx+bw-1,yy-1),fill=top)
            d.line((bx+1,yy-roof+1,bx+bw-1,yy-roof+1),fill='#f0e5c7')
            for xx in range(bx+2,bx+bw-2,3):
                d.point((xx,yy+2),fill='#637e7d')
                if wall>5:d.point((xx,yy+4),fill='#637e7d')
            if bw>8:d.rectangle((bx+2,yy-roof+1,bx+3,yy-roof+2),fill=side)
    forest=trees.load()
    for _ in range(width*height//32):
        x,y=rng.randrange(3,width-3),rng.randrange(6,height-3)
        if not forest[x,y] and (obstacle[x,y] or rng.random()>.036):continue
        d.rectangle((x,y,x+1,y+2),fill='#746f4f')
        d.rectangle((x-2,y-4,x+2,y-1),fill='#4e876a')
        d.rectangle((x-1,y-5,x+1,y),fill='#619976')
        d.rectangle((x-2,y-4,x,y-3),fill='#99bd82')
    for _ in range(width*height//18):
        x,y=rng.randrange(width-5),rng.randrange(height)
        if img.getpixel((x,y))==(104,174,177):d.line((x,y,x+3,y),fill='#90c6bd')
    img.save(target,optimize=True)
    print(target,img.size)
draw_city(sys.argv[1],sys.argv[2])
