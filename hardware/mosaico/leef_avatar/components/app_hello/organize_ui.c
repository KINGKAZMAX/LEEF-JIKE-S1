/* Website v42+ organize/player.js translated to the portable GSP UI owner.
 * All mutable state and decoded artwork are owned by this render-thread object. */
#define GSP_BUNDLE_ENABLE_RAW_IDS
#include "organize_ui.h"
#include "organize_data.h"
#include "bundle_gsp.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <zlib.h>
#ifdef ESP_PLATFORM
#include "esp_timer.h"
#include "esp_log.h"
#endif
#ifdef _WIN32
#include <windows.h>
#endif
struct organize_ui {
    esp_gsp_handle_t ui;

    int page,previous,age,old_age,ms,px,py,press_age,phase;

    void *timer;
    uint16_t *base_pixels;
    int base_page;
    int64_t entered, pressed_at;
    unsigned rules;

    volatile int active;
    bool pressed, linked_summary;

    unsigned char *cache[ORG_ASSET_COUNT];

};
static void set_active(organize_ui_t *s,int value){
#ifdef _WIN32
    InterlockedExchange((volatile LONG*)&s->active,value);
#else
    __atomic_store_n(&s->active,value,__ATOMIC_RELEASE);
#endif
}

static int64_t now_ms(void){
#ifdef ESP_PLATFORM
    return esp_timer_get_time()/1000;
#else
    return (int64_t)GetTickCount64();
#endif
}
static void tick_timer(esp_gsp_handle_t ui,void *ctx){(void)ui;organize_tick(ctx);}
static float mix(float a,float b,float t){return a+(b-a)*t;
}
static float ease(float t){if(t>1)return 1;
if(t<0)return 0;
return t*t*(3-2*t);
}
static bool strategy(int page){int n=org_pages[page].step;
return n>=10&&n<=12;
}
static bool prepare(organize_ui_t *s,int page){
    const org_page_t *p=&org_pages[page];

    for(int i=0;
i<p->count;
i++){
        int a=org_layers[p->start+i].asset;
if(a<0||s->cache[a])continue;

        const org_asset_t *art=&org_assets[a];
uLongf size=(uLongf)art->w*art->h*4;

        unsigned char *data=malloc(size);
if(!data)return false;

        if(uncompress(data,&size,art->data,(uLong)art->size)!=Z_OK){free(data);
return false;
}
        /* Convert once on entry, not for every blended screen pixel.
         * Three bytes: little-endian RGB565 followed by 8-bit alpha. */
        for(size_t px=0;px<(size_t)art->w*art->h;px++){
            unsigned char *in=data+4*px,*out=data+3*px;
            uint16_t color=(uint16_t)(((in[0]>>3)<<11)|((in[1]>>2)<<5)|(in[2]>>3));
            unsigned char alpha=in[3];out[0]=(unsigned char)color;out[1]=(unsigned char)(color>>8);out[2]=alpha;
        }
        s->cache[a]=data;

    }return true;

}
static void prune(organize_ui_t *s){
    for(int a=0;
a<ORG_ASSET_COUNT;
a++){
        bool keep=false;

        const org_page_t *p=&org_pages[s->page];

        for(int i=0;
i<p->count;
i++)if(org_layers[p->start+i].asset==a)keep=true;

        if(!keep){free(s->cache[a]);
s->cache[a]=NULL;
}
    }
}
static void motion(const org_layer_t *l,int page,int age,float *alpha,float *dy){
    *alpha=1;
*dy=0;

    if(l->motion>=3){
        static const float fan[3][9]={{0,4.24264f,6,4.24264f,0,-4.24264f,-6,-4.24264f,0},{0,2.18205f,0,-5.26795f,-10.53589f,-12.71795f,-10.53589f,-5.26795f,0},{0,-2.607f,-8.9f,-15.193f,-17.8f,-15.193f,-8.9f,-2.607f,0}};

        float at=(age%4800)/600.f;
int i=(int)at;
*dy=mix(fan[l->motion-3][i],fan[l->motion-3][i+1],at-i)*.9375f;
return;

    }
    if(!l->motion)return;

    if(l->motion==1){
        bool first=org_pages[page].step==1;

        int delay=first?450:0,fade=first?300:340,end=first?3750:3620,done=first?4070:4000;

        if(age<delay){*alpha=0;
*dy=15;
}
        else if(age<delay+fade){float t=(age-delay)/(float)fade;
t=1-(1-t)*(1-t);
*alpha=t;
*dy=15*(1-t);
}
        else if(age>end){float t=(age-end)/(float)(done-end);
if(t>1)t=1;
*alpha=1-t*t;
*dy=8*t;
}
    }else{
        float t=age/340.f;
if(t>1)t=1;
t=1-(1-t)*(1-t);
*alpha=t;
*dy=20.625f*(1-t);

        if(org_pages[page].route&&age>4070){float v=(age-4070)/340.f;
*alpha=1-(v>1?1:v);
}
    }
}
static void layer(organize_ui_t *s,const esp_gsp_canvas_surface_t *sf,const org_layer_t *l,float x,float y,float w,float h,float opacity,int page,int age){
    if(l->asset<0||!s->cache[l->asset]||w<1||h<1)return;

    float a,dy;
motion(l,page,age,&a,&dy);
opacity*=a;
y+=dy;
if(opacity<=0)return;

    int left=(int)floorf(x),top=(int)floorf(y),right=(int)ceilf(x+w),bottom=(int)ceilf(y+h);

    if(left<sf->x)left=sf->x;
if(top<sf->y)top=sf->y;

    if(right>sf->x+sf->width)right=sf->x+sf->width;
if(bottom>sf->y+sf->height)bottom=sf->y+sf->height;

    const org_asset_t *art=&org_assets[l->asset];
const unsigned char *data=s->cache[l->asset];

    /* Coordinate division and opacity conversion happen once per layer.
     * The inner loop performs only fixed-point addressing and integer blending. */
    int32_t step_x=(int32_t)(65536.f*art->w/w),step_y=(int32_t)(65536.f*art->h/h);
    int32_t start_x=(int32_t)((left-x)*art->w/w*65536.f);
    int32_t source_y=(int32_t)((top-y)*art->h/h*65536.f);
    int opacity256=(int)(opacity*256.f);if(opacity256>256)opacity256=256;
    for(int py=top;py<bottom;py++,source_y+=step_y){
        int sy=source_y>>16;if(sy<0)sy=0;if(sy>=art->h)sy=art->h-1;
        unsigned char *row=(unsigned char*)sf->pixels+(py-sf->y)*sf->stride_bytes;
        const unsigned char *source=data+3*sy*art->w;
        int32_t source_x=start_x;
        for(int px=left;px<right;px++,source_x+=step_x){
            int sx=source_x>>16;if(sx<0)sx=0;if(sx>=art->w)sx=art->w-1;
            const unsigned char *p=source+3*sx;
            unsigned alpha=((unsigned)p[2]*(unsigned)opacity256)>>8;
            if(!alpha)continue;
            uint16_t color=(uint16_t)(p[0]|((uint16_t)p[1]<<8));
            if(sf->pixel_format==ESP_GSP_CANVAS_PIXEL_RGB565){
                uint16_t *dst=(uint16_t*)row+(px-sf->x);
                if(alpha==255){*dst=color;continue;}
                unsigned bg=*dst,inv=255-alpha;
                unsigned r=(((color>>11)*alpha+(bg>>11)*inv+127)/255);
                unsigned g=(( ((color>>5)&63)*alpha+((bg>>5)&63)*inv+127)/255);
                unsigned b=(((color&31)*alpha+(bg&31)*inv+127)/255);
                *dst=(uint16_t)((r<<11)|(g<<5)|b);
            }else{
                unsigned char *dst=row+3*(px-sf->x);
                unsigned c[3]={(color>>11)*255/31,((color>>5)&63)*255/63,(color&31)*255/31};
                for(int i=0;i<3;i++)dst[i]=(unsigned char)((c[i]*alpha+dst[i]*(255-alpha)+127)/255);
            }
        }
    }
}

/* Both completion pages end in a baked summary layer. The live labels take
 * its place when the linked V64 workbench supplies the result. */
static bool use_art(const organize_ui_t *s, const org_page_t *page, int index)
{
    return !s->linked_summary || page->step != 30 || index != page->count - 1;
}

static void draw(const esp_gsp_canvas_surface_t *sf,void *ctx){
    organize_ui_t *s=ctx;
int bpp=sf->pixel_format==ESP_GSP_CANVAS_PIXEL_RGB565?2:3;

    for(int y=0;
y<sf->height;
y++)memset((unsigned char*)sf->pixels+y*sf->stride_bytes,0,sf->width*bpp);

    const org_page_t *now=&org_pages[s->page];
float t=s->previous<0?1:ease(s->age/(float)(s->ms?s->ms:1));

    const org_page_t *old=s->previous<0?NULL:&org_pages[s->previous];
    int cached_prefix=0;
    if(!old&&s->base_pixels&&sf->pixel_format==ESP_GSP_CANVAS_PIXEL_RGB565){
        while(cached_prefix<now->count&&!org_layers[now->start+cached_prefix].motion)cached_prefix++;
        if(cached_prefix&&s->base_page!=s->page){
            memset(s->base_pixels,0,480*480*sizeof(uint16_t));
            esp_gsp_canvas_surface_t base={.pixels=s->base_pixels,.stride_bytes=960,.x=0,.y=0,.width=480,.height=480,.pixel_format=ESP_GSP_CANVAS_PIXEL_RGB565};
            for(int i=0;i<cached_prefix;i++){
                if (!use_art(s, now, i)) continue;
                const org_layer_t *l=&org_layers[now->start+i];
                layer(s,&base,l,l->x,l->y,l->w,l->h,l->alpha,s->page,0);
            }
            s->base_page=s->page;
        }
        if(cached_prefix)for(int y=0;y<sf->height;y++)memcpy((unsigned char*)sf->pixels+y*sf->stride_bytes,s->base_pixels+(sf->y+y)*480+sf->x,sf->width*sizeof(uint16_t));
    }

    if(old&&t<1)for(int i=0;
i<old->count;
i++){
        if (!use_art(s, old, i)) continue;
        const org_layer_t *l=&org_layers[old->start+i];
bool matched=false;

        for(int j=0;
j<now->count;
j++)if(org_layers[now->start+j].key==l->key)matched=true;

        if(!matched)layer(s,sf,l,l->x,l->y,l->w,l->h,l->alpha*(1-t),s->previous,s->old_age);

    }
    for(int i=cached_prefix;
i<now->count;
i++){
        if (!use_art(s, now, i)) continue;
        const org_layer_t *dst=&org_layers[now->start+i],*src=NULL;

        if(old&&t<1)for(int j=0;
j<old->count;
j++)if(org_layers[old->start+j].key==dst->key){src=&org_layers[old->start+j];
break;
}
        if(src){
            float x=mix(src->x,dst->x,t),y=mix(src->y,dst->y,t),w=mix(src->w,dst->w,t),h=mix(src->h,dst->h,t);

            if(src->asset==dst->asset)layer(s,sf,dst,x,y,w,h,mix(src->alpha,dst->alpha,t),s->previous,s->old_age);

            else{layer(s,sf,src,x,y,w,h,src->alpha*(1-t),s->previous,s->old_age);
layer(s,sf,dst,x,y,w,h,dst->alpha*t,s->page,0);
}
        }else layer(s,sf,dst,dst->x,dst->y,dst->w,dst->h,dst->alpha*(old&&t<1?t:1),s->page,s->age-s->ms>0?s->age-s->ms:0);

    }
    if(now->step==15)for(int i=0;i<ORG_EDGE_COUNT;i++){
        const org_edge_t *e=&org_edges[i];
        if(e->from!=s->page||!e->rule||!(s->rules&(unsigned)e->rule))continue;
        for(int y=sf->y;y<sf->y+sf->height;y++)for(int x=sf->x;x<sf->x+sf->width;x++){
            if(x<e->x||y<e->y||x>=e->x+e->w||y>=e->y+e->h)continue;
            if(x>=e->x+2&&y>=e->y+2&&x<e->x+e->w-2&&y<e->y+e->h-2)continue;
            unsigned char *row=(unsigned char*)sf->pixels+(y-sf->y)*sf->stride_bytes;
            if(sf->pixel_format==ESP_GSP_CANVAS_PIXEL_RGB565)((uint16_t*)row)[x-sf->x]=0xde3f;
            else{unsigned char *p=row+3*(x-sf->x);p[0]=217;p[1]=198;p[2]=255;}
        }
    }
}
static bool go(organize_ui_t *s,int page,int ms){
    if(page<0||!prepare(s,page))return false;

    s->previous=s->page;
s->old_age=s->age;
s->page=page;
s->age=0;
s->entered=now_ms();
s->ms=ms;

    (void)esp_gsp_canvas_invalidate(s->ui,GSP_LEEF_BIND_FILE_A);
    return true;
}
static void act(organize_ui_t *s,const org_edge_t *e){
    if(e->rule){s->rules^=(unsigned)e->rule;
(void)esp_gsp_canvas_invalidate(s->ui,GSP_LEEF_BIND_FILE_A);
}
    else if(e->to>=0)go(s,e->to,e->ms);

}
organize_ui_t *organize_create(esp_gsp_handle_t ui){organize_ui_t *s=calloc(1,sizeof(*s));
if(s){s->ui=ui;
s->base_page=-1;
s->base_pixels=malloc(480*480*sizeof(uint16_t));
s->timer=esp_gsp_timer_create(ui,33,tick_timer,s);
if(!s->timer){free(s);return NULL;}
s->previous=-1;
}return s;
}
void organize_destroy(organize_ui_t *s){if(!s)return;
free(s->base_pixels);
(void)esp_gsp_timer_delete(s->ui,s->timer);
for(int i=0;
i<ORG_ASSET_COUNT;
i++)free(s->cache[i]);
free(s);
}
bool organize_active(organize_ui_t *s){
if(!s)return false;
#ifdef _WIN32
return InterlockedCompareExchange((volatile LONG*)&s->active,0,0)!=0;
#else
return __atomic_load_n(&s->active,__ATOMIC_ACQUIRE)!=0;
#endif
}
static bool open_page(organize_ui_t *s, int page, unsigned rules){
    if(!s || !prepare(s,page))return false;
    s->page=page;

    s->previous=-1;
s->age=0;
s->entered=now_ms();
s->ms=0;
s->rules=rules;
s->pressed=false;
set_active(s,1);

    (void)esp_gsp_component_set_position(s->ui,GSP_LEEF_OBJ_KEY_FILE_A,0,0);

    (void)esp_gsp_component_set_visible(s->ui,GSP_LEEF_OBJ_KEY_FILE_A,true);

    (void)esp_gsp_component_set_visible(s->ui,GSP_LEEF_OBJ_KEY_FILE_B,false);

    (void)esp_gsp_component_set_visible(s->ui,GSP_LEEF_OBJ_KEY_FILE_OVERLAY,true);

    if(esp_gsp_canvas_set_draw_cb(s->ui,GSP_LEEF_BIND_FILE_A,draw,s)!=ESP_GSP_OK){set_active(s,0);
return false;
}return true;

}

bool organize_open(organize_ui_t *s,bool desktop){
    return open_page(s, desktop ? ORG_B_START : 0, 4);
}

static void completion(organize_ui_t *s, leef_view_t view)
{
    bool show = view.page == 30 && view.count > 0;
    if (show != s->linked_summary) {
        s->linked_summary = show;
        s->base_page = -1;
        (void)esp_gsp_canvas_invalidate(s->ui, GSP_LEEF_BIND_FILE_A);
    }
    if (show) {
        char title[48], detail[64];
        (void)snprintf(title, sizeof(title), "已整理 %u 个文件", (unsigned)view.count);
        (void)snprintf(detail, sizeof(detail), "分为 %u 组 · 改名 %u 个",
                       (unsigned)view.groups, (unsigned)view.renamed);
        (void)esp_gsp_component_set_text(s->ui, GSP_LEEF_OBJ_KEY_ORGANIZE_DONE_TITLE, title);
        (void)esp_gsp_component_set_text(s->ui, GSP_LEEF_OBJ_KEY_ORGANIZE_DONE_DETAIL, detail);
    }
    (void)esp_gsp_component_set_visible(s->ui, GSP_LEEF_OBJ_KEY_ORGANIZE_DONE_TITLE, show);
    (void)esp_gsp_component_set_visible(s->ui, GSP_LEEF_OBJ_KEY_ORGANIZE_DONE_DETAIL, show);
}

bool organize_show(organize_ui_t *s, leef_view_t view)
{
    int start = view.scene == LEEF_VIEW_DESKTOP ? ORG_B_START : 0;
    int end = start + ORG_B_START;
    int page = start;
    while (page < end && org_pages[page].step != view.page) ++page;
    if (page == end) return false;
    if (!organize_active(s)) {
        if (!open_page(s, page, view.rules)) return false;
    } else if (page != s->page) {
        int duration = 260;
        for (int i = 0; i < ORG_EDGE_COUNT; ++i) {
            if (org_edges[i].from == s->page && org_edges[i].to == page) {
                duration = org_edges[i].ms;
                break;
            }
        }
        if (!go(s, page, duration)) return false;
    }
    completion(s, view);
    if (s->rules != view.rules) {
        s->rules = view.rules;
        (void)esp_gsp_canvas_invalidate(s->ui, GSP_LEEF_BIND_FILE_A);
    }
    return true;
}

void organize_close(organize_ui_t *s)
{
    if (!organize_active(s)) return;
    completion(s, (leef_view_t){0});
    set_active(s, 0);
    s->pressed = false;
    (void)esp_gsp_canvas_stop(s->ui, GSP_LEEF_BIND_FILE_A);
    (void)esp_gsp_component_set_visible(s->ui, GSP_LEEF_OBJ_KEY_FILE_OVERLAY, false);
}

void organize_key(organize_ui_t *s,int code,bool held){
    if(!organize_active(s))return;
if(strategy(s->page)&&held)code+=1000;

    for(int i=0;
i<ORG_EDGE_COUNT;
i++)if(org_edges[i].from==s->page&&org_edges[i].kind==1&&org_edges[i].code==code){act(s,&org_edges[i]);
break;
}
}
void organize_pointer(organize_ui_t *s,int x,int y,bool down){
    if(!organize_active(s))return;

    if(down&&!s->pressed){s->px=x;
s->py=y;
s->press_age=0;
s->pressed_at=now_ms();
}
    if(!down&&s->pressed){
        s->press_age=(int)(now_ms()-s->pressed_at);
        int dx=x-s->px,dy=y-s->py;

        if(abs(dx)<20&&abs(dy)<20&&x>340&&y<110){organize_close(s);
}
        else if(strategy(s->page)&&abs(dx)>=28&&abs(dx)>abs(dy))organize_key(s,dx>0?65:83,false);

        else if(abs(dx)<20&&abs(dy)<20){
            const org_edge_t *hit=NULL;
int area=480*480+1;

            for(int i=0;
i<ORG_EDGE_COUNT;
i++){const org_edge_t *e=&org_edges[i];
if(e->from==s->page&&(e->kind==2||(e->kind==3&&s->press_age>=420))&&x>=e->x&&y>=e->y&&x<=e->x+e->w&&y<=e->y+e->h&&e->w*e->h<area){hit=e;
area=e->w*e->h;
}}
            if(hit)act(s,hit);

        }
    }s->pressed=down;

}
void organize_tick(organize_ui_t *s){
    if(!organize_active(s))return;
    int prior_age=s->age;
    s->age=(int)(now_ms()-s->entered);
    if(s->pressed)s->press_age=(int)(now_ms()-s->pressed_at);
    if(s->previous>=0){
        (void)esp_gsp_canvas_invalidate(s->ui,GSP_LEEF_BIND_FILE_A);
        if(s->age>=s->ms){s->previous=-1;prune(s);}
        return;
    }
    /* Once the bubble/reminder settles, stop repainting it. During idle fan
     * motion restore only the affected rectangles, not the whole OLED. */
    const org_page_t *page=&org_pages[s->page];
    int x1=480,y1=480,x2=0,y2=0;
    for(int i=0;i<page->count;i++){
        const org_layer_t *l=&org_layers[page->start+i];
        if(!l->motion)continue;
        if(l->motion<3&&prior_age-s->ms>4500)continue;
        int lft=(int)floorf(l->x)-2,top=(int)floorf(l->y)-24;
        int rgt=(int)ceilf(l->x+l->w)+2,bot=(int)ceilf(l->y+l->h)+24;
        if(lft<x1)x1=lft;
        if(top<y1)y1=top;
        if(rgt>x2)x2=rgt;
        if(bot>y2)y2=bot;
    }
    if(x1<0)x1=0;
    if(y1<0)y1=0;
    if(x2>480)x2=480;
    if(y2>480)y2=480;
    if(x2>x1&&y2>y1){
        gsp_rect_t dirty={(int16_t)x1,(int16_t)y1,(int16_t)x2,(int16_t)y2};
        (void)esp_gsp_canvas_invalidate_dirty(s->ui,GSP_LEEF_BIND_FILE_A,dirty);
    }
}
