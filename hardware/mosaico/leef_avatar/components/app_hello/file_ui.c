#define GSP_BUNDLE_ENABLE_RAW_IDS
#include "file_ui.h"
#include "file_art.h"
#include "file_flow.h"
#include "organize_ui.h"
#include <zlib.h>
#include "bundle_gsp.h"
#include <stdlib.h>
#ifdef _WIN32
#include <windows.h>
#endif

struct file_ui {
    organize_ui_t *organize;
    esp_gsp_handle_t ui;
    int page, layer, age, transition_age, duration, direction;
    int x, y, press_age;
    volatile int active;
    bool pressed, moving, desktop_driven;
};
static const gsp_component_key_t layers[] = {GSP_LEEF_OBJ_KEY_FILE_A, GSP_LEEF_OBJ_KEY_FILE_B};
static const uint16_t binds[] = {GSP_LEEF_BIND_FILE_A, GSP_LEEF_BIND_FILE_B};
static esp_gsp_err_t load_image(file_ui_t *s,int bind,int page){
    const file_art_t *a=&file_art[page];uLongf n=(uLongf)a->raw_size;
    void *p=malloc(n);if(!p)return ESP_GSP_ERR_NO_MEM;
    if(uncompress(p,&n,a->data,(uLong)a->size)!=Z_OK){free(p);return ESP_GSP_ERR_INVALID_ARG;}
    esp_gsp_err_t err=esp_gsp_set_image(s->ui,(uint16_t)bind,p,n);free(p);return err;
}

static bool go(file_ui_t *s, const file_edge_t *e)
{
    if (!e || s->moving) return false;
    int next = 1 - s->layer;
    if (load_image(s,binds[next],e->to) != ESP_GSP_OK) return false;
    s->page = e->to;
    s->age = 0;
    s->duration = e->ms;
    s->direction = e->direction;
    s->transition_age = -100;
    s->moving = true;
    return true;
}
static void key(file_ui_t *s, int code)
{
    for (size_t i=0; i<EDGE_COUNT; ++i) {
        if (edges[i].from==s->page && edges[i].kind==2 && edges[i].code==code) {
            go(s, &edges[i]); return;
        }
    }
}
static void set_active(file_ui_t *s, int value);
static void pointer(esp_gsp_handle_t ui, int32_t x, int32_t y, bool down, void *ctx)
{
    (void)ui;
    file_ui_t *s=ctx;
    if(s->desktop_driven)return;
    if(organize_active(s->organize)){organize_pointer(s->organize,x,y,down);return;}
    if (!s->active || s->moving) return;
    if (down && !s->pressed) { s->x=x; s->y=y; s->press_age=0; }
    if (!down && s->pressed) {
        int dx=x-s->x, dy=y-s->y;
        if (abs(dx)<20 && abs(dy)<20 && x>340 && y<110) {
            set_active(s,0); s->pressed=false;
            (void)esp_gsp_component_set_visible(s->ui,GSP_LEEF_OBJ_KEY_FILE_OVERLAY,false);
            return;
        }
        if (abs(dx)>45 || abs(dy)>45) key(s,abs(dx)>abs(dy)?(dx<0?39:37):(dy<0?40:38));
        else if (s->press_age>=550) key(s,65);
        else for (size_t i=0; i<EDGE_COUNT; ++i) {
            const file_edge_t *e=&edges[i];
            if (e->from==s->page && e->kind==3 && x>=e->x && y>=e->y && x<e->x+e->w && y<e->y+e->h) {go(s,e); break;}
        }
    }
    s->pressed=down;
}
file_ui_t *file_ui_create(esp_gsp_handle_t ui)
{
    file_ui_t *s=calloc(1,sizeof(*s));
    if (!s) return NULL;
    s->ui=ui;
    s->organize=organize_create(ui);
    if(!s->organize){free(s);return NULL;}
    if (esp_gsp_set_pointer_observer(ui,pointer,s)!=ESP_GSP_OK) {free(s);return NULL;}
    return s;
}
void file_ui_destroy(file_ui_t *s)
{
    if (!s) return;
    (void)esp_gsp_set_pointer_observer(s->ui,NULL,NULL);
    organize_destroy(s->organize);
    free(s);
}
static void set_active(file_ui_t *s, int value)
{
#ifdef _WIN32
    InterlockedExchange((volatile LONG *)&s->active, value);
#else
    __atomic_store_n(&s->active, value, __ATOMIC_RELEASE);
#endif
}
bool file_ui_active(file_ui_t *s)
{
    if (!s) return false;
    if(organize_active(s->organize))return true;
#ifdef _WIN32
    return InterlockedCompareExchange((volatile LONG *)&s->active,0,0) != 0;
#else
    return __atomic_load_n(&s->active,__ATOMIC_ACQUIRE) != 0;
#endif
}
static bool open_page(file_ui_t *s, int page)
{
    if(load_image(s,binds[0],page)!=ESP_GSP_OK)return false;
    s->page=page;s->age=0;set_active(s,1);s->moving=false;s->layer=0;s->pressed=false;
    (void)esp_gsp_component_set_position(s->ui,layers[0],0,0);
    (void)esp_gsp_component_set_visible(s->ui,layers[0],true);
    (void)esp_gsp_component_set_visible(s->ui,layers[1],false);
    (void)esp_gsp_component_set_visible(s->ui,GSP_LEEF_OBJ_KEY_FILE_OVERLAY,true);
    return true;
}
void file_ui_open(file_ui_t *s)
{
    if (!s) return;
    if(organize_active(s->organize)){organize_key(s->organize,83,false);return;}
    (void)open_page(s, 0);
}
void file_ui_action(file_ui_t *s) {
    if(!s)return;
    if(organize_active(s->organize))organize_key(s->organize,65,false);
    else if(s->active)key(s,65);
    else (void)organize_open(s->organize,false);
}
void file_ui_hold(file_ui_t *s,bool right){
    if(!s)return;
    if(organize_active(s->organize))organize_key(s->organize,right?83:65,true);
    else if(!s->active)(void)organize_open(s->organize,true);
}
void file_ui_tick(file_ui_t *s)
{
    if(s&&organize_active(s->organize))return;
    if (!s || !s->active) return;
    s->age+=50;
    if (s->pressed) s->press_age+=50;
    if(s->moving) {
        s->transition_age+=50;
        if(s->transition_age<0)return;
        int next=1-s->layer;
        float t=(float)s->transition_age/(float)(s->duration?s->duration:1);
        if(t>1)t=1;
        float ease=t*t*(3-2*t);
        int offset=(int)((1-ease)*480);
        int x=s->direction==1?-offset:s->direction==2?offset:0;
        int y=s->direction==3?-offset:s->direction==4?offset:0;
        (void)esp_gsp_component_set_position(s->ui,layers[next],x,y);
        (void)esp_gsp_component_set_visible(s->ui,layers[next],true);
        /* The incoming layer must be above the outgoing one in both directions. */
        if (next==0) (void)esp_gsp_component_set_visible(s->ui,layers[1],false);
        if(t>=1) {
            (void)esp_gsp_component_set_visible(s->ui,layers[s->layer],false);
            s->layer=next;s->moving=false;s->age=0;
        }
        return;
    }
    if(!s->desktop_driven)
        for(size_t i=0;i<EDGE_COUNT;++i) if(edges[i].from==s->page && edges[i].kind==1 && s->age>=edges[i].code) {go(s,&edges[i]);break;}
}

bool file_ui_show_desktop_view(file_ui_t *s, leef_view_t view)
{
    s->desktop_driven = true;
    if (view.scene == LEEF_VIEW_DOWNLOADS || view.scene == LEEF_VIEW_DESKTOP) {
        if (!organize_show(s->organize, view))
            return false;
        set_active(s, 0);
        return true;
    }
    organize_close(s->organize);
    if (view.scene == LEEF_VIEW_IDLE) {
        if (s->active)
            (void)esp_gsp_component_set_visible(s->ui, GSP_LEEF_OBJ_KEY_FILE_OVERLAY, false);
        set_active(s, 0);
        return true;
    }
    if (view.scene != LEEF_VIEW_FILE || view.page >= FILE_ART_COUNT) return false;
    if (s->active && s->page == view.page) return true;
    if (s->active && !s->moving) {
        for (size_t i = 0; i < EDGE_COUNT; ++i) {
            if (edges[i].from == s->page && edges[i].to == view.page) return go(s, &edges[i]);
        }
    }
    return open_page(s, view.page);
}

void file_ui_release_desktop(file_ui_t *s)
{
    s->desktop_driven = false;
}
