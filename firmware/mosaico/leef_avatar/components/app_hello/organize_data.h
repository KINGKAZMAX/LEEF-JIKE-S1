#pragma once
#include <stddef.h>
typedef struct {int w,h;size_t size;const unsigned char *data;} org_asset_t;
typedef struct {int key,asset;float x,y,w,h,alpha;int motion;} org_layer_t;
typedef struct {int start,count,step,route;} org_page_t;
typedef struct {int from,to,kind,code,x,y,w,h,ms,rule;} org_edge_t;
#define ORG_ASSET_COUNT 76
#define ORG_EDGE_COUNT 117
#define ORG_B_START 13
extern const org_asset_t org_assets[];
extern const org_layer_t org_layers[];
extern const org_page_t org_pages[];
extern const org_edge_t org_edges[];
