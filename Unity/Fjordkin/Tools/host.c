/* Thin in-process host. Only the packaged world is evaluated; messages are data. */
#include <stdlib.h>
#include <stdio.h>
#include "quickjs.h"
#ifdef _WIN32
#define API __declspec(dllexport)
#else
#define API __attribute__((visibility("default")))
#endif

typedef struct {
    JSRuntime *rt;
    JSContext *ctx;
    JSValue invoke;
    const char *out;
} World;

static const char *result(World *w, JSValue value) {
    JSContext *ctx = w->ctx;
    if (w->out) JS_FreeCString(ctx,w->out);
    if (JS_IsException(value)) {
        JSValue exc = JS_GetException(ctx);
        JSValue stack = JS_GetPropertyStr(ctx,exc,"stack");
        const char *err = JS_ToCString(ctx,exc);
        const char *trace = JS_ToCString(ctx,stack);
        char info[1500];
        snprintf(info,sizeof(info),"%s\n%s",err ? err : "Exception",trace ? trace : "");
        value = JS_NewString(ctx,info);
        JS_FreeCString(ctx,err);
        JS_FreeCString(ctx,trace);
        JS_FreeValue(ctx,stack);
        JS_FreeValue(ctx,exc);
    }
    w->out = JS_ToCString(ctx,value);
    JS_FreeValue(ctx,value);
    return w->out;
}
API void fk_close(World *w) {
    if (!w) return;
    if (w->ctx) {
        if (w->out) JS_FreeCString(w->ctx,w->out);
        JS_FreeValue(w->ctx,w->invoke);
        JS_FreeContext(w->ctx);
    }
    if (w->rt) JS_FreeRuntime(w->rt);
    free(w);
}
API World *fk_open(void) {
    World *w = calloc(1,sizeof(*w));
    if(!w) return NULL;
    w->invoke = JS_UNDEFINED;
    if(!(w->rt = JS_NewRuntime())) {fk_close(w);return NULL;}
    JS_SetMemoryLimit(w->rt,96u<<20);
    JS_SetMaxStackSize(w->rt,768u<<10);
    if(!(w->ctx = JS_NewContext(w->rt))) {fk_close(w);return NULL;}
    return w;
}
API const char *fk_load(World *w,const char *script,int size) {
    JSContext *ctx=w->ctx;
    JSValue v = JS_Eval(ctx,script,size,"camp.js",JS_EVAL_TYPE_GLOBAL);
    if(JS_IsException(v)) return result(w,v);
    JS_FreeValue(ctx,v);
    JSValue global = JS_GetGlobalObject(ctx);
    JS_FreeValue(ctx,w->invoke);
    w->invoke = JS_GetPropertyStr(ctx,global,"fjord");
    JS_FreeValue(ctx,global);
    return JS_IsFunction(ctx,w->invoke) ? "ready" : "No entry";
}
API const char *fk_step(World *w,const char *input) {
    JSContext *ctx=w->ctx;
    JSValue arg=JS_NewString(ctx,input);
    JSValue v=JS_Call(ctx,w->invoke,JS_UNDEFINED,1,&arg);
    JS_FreeValue(ctx,arg);
    JSContext *job=NULL;
    for(int i=0; i<32 && JS_IsJobPending(w->rt);i++) {
        if(JS_ExecutePendingJob(w->rt,&job)<0) {
            JS_FreeValue(ctx,v);
            return result(w,JS_EXCEPTION);
        }
    }
    return result(w,v);
}
