// Small native window used by the packaged launcher. Anonymous pipes carry only
// the same flags and actions used by the PowerShell interface in source mode.
#include <wincrypt.h>

static HWND entry,previousApp;
static DWORD previousPid;
static WNDPROC savedEdit;
static HANDLE hIn, hOut;
static HFONT font;
static HBRUSH surface;
static int active, reviewing, motion=1, loud, phase, voiceMode;
static const wchar_t *voiceLabels[] = { L"Session active",L"Session active",L"Connecting",L"Listening",L"Hearing sound",L"Mic muted",L"Working",L"Check microphone",L"Speaking",L"Buffering audio" };
static int scale=96;
static int u(int n) {return MulDiv(n,scale,96);}

static void emitLine(HWND win, const char *s) {
    DWORD count;
    if (!WriteFile(hOut,s,(DWORD)lstrlenA(s),&count,NULL)) PostMessageW(win,WM_CLOSE,0,0);
}
static void submitBar(HWND win) {
    if (active) {emitLine(win,"stop\n");return;}
    if (reviewing) {emitLine(win,"focus\n");return;}
    WCHAR text[141];
    int n=GetWindowTextW(entry,text,ARRAYSIZE(text));
    if (!n) {emitLine(win,"mic\n");return;}
    char bytes[600], line[850]="app:";
    n=WideCharToMultiByte(CP_UTF8,0,text,n,bytes,sizeof bytes,NULL,NULL);
    DWORD size=sizeof(line)-6;
    if(n>0 && CryptBinaryToStringA((BYTE*)bytes,n,CRYPT_STRING_BASE64|CRYPT_STRING_NOCRLF,line+4,&size)){
        // A typed shortcut belongs to the app in front before the bar took focus.
        DWORD pid=0;
        if(previousApp && GetForegroundWindow()==win && IsWindowVisible(previousApp) && !IsIconic(previousApp)
           && GetWindowThreadProcessId(previousApp,&pid) && pid==previousPid)
            SetForegroundWindow(previousApp);
        StringCchCatA(line,ARRAYSIZE(line),"\n");emitLine(win,line);
    }
    SetWindowTextW(entry,L"");
}
static LRESULT CALLBACK editKeys(HWND h,UINT m,WPARAM w,LPARAM l) {
    if (m==WM_KEYDOWN && w==VK_RETURN){submitBar(GetParent(h));return 0;}
    if (m==WM_KEYDOWN && w==VK_ESCAPE){emitLine(GetParent(h),"stop\n");return 0;}
    if (m==WM_CHAR && (w==VK_RETURN||w==VK_ESCAPE))return 0;
    LRESULT r=CallWindowProcW(savedEdit,h,m,w,l);
    if(m==WM_PAINT && !GetWindowTextLengthW(h)){
        HDC dc=GetDC(h);RECT r;GetClientRect(h,&r);
        HGDIOBJ old=SelectObject(dc,font);
        SetTextColor(dc,RGB(222,221,233));SetBkMode(dc,TRANSPARENT);
        DrawTextW(dc,L"Control computer",-1,&r,DT_SINGLELINE|DT_LEFT);
        SelectObject(dc,old);ReleaseDC(h,dc);
    }
    if(m==WM_SETFOCUS||m==WM_KILLFOCUS) InvalidateRect(h,NULL,TRUE);
    return r;
}
static void pollFlags(HWND win){
    DWORD n=0,got;
    if(!PeekNamedPipe(hIn,NULL,0,NULL,&n,NULL)){DestroyWindow(win);return;}
    while(n>=5){
        char state[5];
        if(!ReadFile(hIn,state,5,&got,NULL)||got!=5){DestroyWindow(win);return;}
        n-=5;
        active=state[0]=='1'; reviewing=state[1]=='1';
        motion=state[2]=='1';
        voiceMode=state[3]>='0'&&state[3]<='9'?state[3]-'0':0;
        loud=voiceMode==1||voiceMode==4||voiceMode==8;
        ShowWindow(entry,(active||reviewing)?SW_HIDE:SW_SHOWNOACTIVATE);
    }
    if(motion)phase=(phase+(active?3:1))%24;
    InvalidateRect(win,NULL,FALSE);
}
static LRESULT CALLBACK barProc(HWND win,UINT m,WPARAM w,LPARAM l){
    switch(m){
    case WM_ACTIVATE:
        if(LOWORD(w)!=WA_INACTIVE){
            previousApp=(HWND)l;
            previousPid=0;
            if(previousApp)GetWindowThreadProcessId(previousApp,&previousPid);
        }
        break;
    case WM_CREATE:
        entry=CreateWindowExW(0,L"EDIT",L"",WS_CHILD|WS_VISIBLE|ES_AUTOHSCROLL,
            u(30),u(9),u(151),u(19),win,NULL,instance,NULL);
        if(!entry)return -1;
        SendMessageW(entry,EM_SETLIMITTEXT,140,0);
        SendMessageW(entry,WM_SETFONT,(WPARAM)font,TRUE);
        savedEdit=(WNDPROC)SetWindowLongPtrW(entry,GWLP_WNDPROC,(LONG_PTR)editKeys);
        if(!savedEdit||!SetTimer(win,1,65,NULL))return -1;
        return 0;
    case WM_CTLCOLOREDIT:{
        HDC dc=(HDC)w;
        SetTextColor(dc,RGB(248,248,255));SetBkColor(dc,RGB(50,49,60));
        return (LRESULT)surface;
    }
    case WM_HOTKEY:
        if(w==1)emitLine(win,active?"stop\n":"mic\n");
        if(w==2)emitLine(win,"stop\n");
        return 0;
    case WM_TIMER:{
        static DWORD first=0;static BOOL wasDown=FALSE;
        BOOL down=(GetAsyncKeyState(VK_ESCAPE)&0x8000)!=0;
        if(down&&!wasDown&&active){
            DWORD now=GetTickCount();
            if(first&&now-first<1000){emitLine(win,"stop\n");first=0;}else first=now;
        }
        wasDown=down;
        pollFlags(win);return 0;
    }
    case WM_KEYDOWN: if(w==VK_ESCAPE)emitLine(win,"stop\n");return 0;
    case WM_LBUTTONDOWN:{
        int x=LOWORD(l);
        if(x<u(28))SendMessageW(win,WM_NCLBUTTONDOWN,HTCAPTION,0);
        else if(x>=u(216))DestroyWindow(win);
        else if(x>=u(184))submitBar(win);
        else if(reviewing)emitLine(win,"focus\n");
        else if(!active)SetFocus(entry);
        return 0;
    }
    case WM_PAINT:{
        PAINTSTRUCT ps;
        HDC dc=BeginPaint(win,&ps);
        RECT rc;
        GetClientRect(win,&rc);
        FillRect(dc,&rc,surface);
        SetBkMode(dc,TRANSPARENT);
        HGDIOBJ oldFont=SelectObject(dc,font);
        if(reviewing||active){
            RECT label={u(30),0,u(184),u(36)};
            SetTextColor(dc,RGB(231,224,255));
            DrawTextW(dc,reviewing?L"Review in Aether":voiceLabels[voiceMode],-1,&label,DT_SINGLELINE|DT_VCENTER);
        }
        SelectObject(dc,oldFont);
        HPEN meter=CreatePen(PS_SOLID,u(2),active?RGB(105,243,207):RGB(194,171,255));
        HGDIOBJ old=SelectObject(dc,meter);
        for(int i=0;i<5;i++){
            int step=(phase+i*4)%24;
            int h=2+(i==2?3:0)+(motion?(step<12?step:24-step)/4:1)+(loud?2:0);
            MoveToEx(dc,u(9+i*4),u(18-h),NULL);LineTo(dc,u(9+i*4),u(18+h));
        }
        HPEN pen=CreatePen(PS_SOLID,u(1),RGB(241,237,255));
        SelectObject(dc,pen);
        if(active){
            RECT r={u(195),u(13),u(205),u(23)};
            HBRUSH pink=CreateSolidBrush(RGB(255,152,169));FillRect(dc,&r,pink);DeleteObject(pink);
        } else {
            HGDIOBJ oldBrush=SelectObject(dc,GetStockObject(NULL_BRUSH));
            RoundRect(dc,u(197),u(10),u(204),u(21),u(6),u(6));
            Arc(dc,u(194),u(11),u(207),u(24),u(194),u(17),u(207),u(17));
            MoveToEx(dc,u(200),u(23),NULL);LineTo(dc,u(200),u(27));
            SelectObject(dc,oldBrush);
        }
        MoveToEx(dc,u(220),u(14),NULL);LineTo(dc,u(228),u(22));
        MoveToEx(dc,u(220),u(22),NULL);LineTo(dc,u(228),u(14));
        SelectObject(dc,old);DeleteObject(meter);DeleteObject(pen);
        EndPaint(win,&ps);return 0;
    }
    case WM_DESTROY:UnregisterHotKey(win,1);UnregisterHotKey(win,2);KillTimer(win,1);PostQuitMessage(0);return 0;
    }
    return DefWindowProcW(win,m,w,l);
}
static int runBar(void){
    hIn=GetStdHandle(STD_INPUT_HANDLE);hOut=GetStdHandle(STD_OUTPUT_HANDLE);
    if(GetFileType(hIn)!=FILE_TYPE_PIPE||GetFileType(hOut)!=FILE_TYPE_PIPE)return 1;
    HDC dc=GetDC(NULL);scale=GetDeviceCaps(dc,LOGPIXELSX);ReleaseDC(NULL,dc);
    surface=CreateSolidBrush(RGB(50,49,60));
    font=CreateFontW(-u(13),0,0,0,FW_NORMAL,0,0,0,DEFAULT_CHARSET,0,0,CLEARTYPE_QUALITY,0,L"Segoe UI");
    WNDCLASSW cls={0};
    cls.hInstance=instance;cls.lpfnWndProc=barProc;cls.lpszClassName=L"AetherControlBar";
    cls.hCursor=LoadCursorW(NULL,IDC_ARROW);cls.hbrBackground=surface;
    if(!RegisterClassW(&cls))return 1;
    RECT area;SystemParametersInfoW(SPI_GETWORKAREA,0,&area,0);
    HWND win=CreateWindowExW(WS_EX_TOOLWINDOW|WS_EX_TOPMOST,cls.lpszClassName,L"Aether controls",
      WS_POPUP|WS_CLIPCHILDREN,(area.left+area.right-u(240))/2,area.top+u(14),u(240),u(36),NULL,NULL,instance,NULL);
    if(!win)return 1;
    SetWindowRgn(win,CreateRoundRectRgn(0,0,u(240)+1,u(36)+1,u(36),u(36)),TRUE);
    // Force the actual popup visible even with a hidden console launcher.
    ShowWindow(win,SW_SHOWNOACTIVATE);
    SetWindowPos(win,HWND_TOPMOST,0,0,0,0,SWP_NOSIZE|SWP_NOMOVE|SWP_SHOWWINDOW|SWP_NOACTIVATE);
    UpdateWindow(win);
    if(!IsWindowVisible(win))return 1;
    emitLine(win,"ready\n");
    if(!RegisterHotKey(win,1,MOD_CONTROL|MOD_ALT|MOD_NOREPEAT,VK_SPACE))emitLine(win,"hotkey-busy\n");
    RegisterHotKey(win,2,MOD_CONTROL|MOD_ALT|MOD_NOREPEAT,VK_ESCAPE);
    MSG msg;
    while(GetMessageW(&msg,NULL,0,0)>0){
        TranslateMessage(&msg);DispatchMessageW(&msg);
    }
    DeleteObject(surface);DeleteObject(font);
    return 0;
}

// A single layered, click-through surface. Build the antialiased sprite once.
#include <math.h>
static double arrowDistance(double x,double y){
    const double xy[][2]={{3,3},{15.2,7.3},{9.2,9.5},{7.1,15.6}};
    double best=1e8;
    int inside=0;
    for(int i=0,j=3;i<4;j=i++){
        double a=xy[j][0],b=xy[j][1],dx=xy[i][0]-a,dy=xy[i][1]-b;
        double t=((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy);
        t=t<0?0:t>1?1:t;
        double u=x-a-t*dx,v=y-b-t*dy;
        if(u*u+v*v<best)best=u*u+v*v;
        if((b>y)!=(xy[i][1]>y)&&x<a+(y-b)*dx/dy)inside=!inside;
    }
    return (inside?-1:1)*sqrt(best);
}
static void arrowPixels(DWORD *pixels,int size){
    for(int y=0;y<size;y++)for(int x=0;x<size;x++){
        unsigned alpha=0,color=0;
        for(int i=0;i<4;i++)for(int j=0;j<4;j++){
            double px=(x+(i+.5)/4)*26/size-3,py=(y+(j+.5)/4)*26/size-3;
            double d=arrowDistance(px,py);
            if(d<2.65){alpha+=255;color+=d<1.28?10:255;}
            else{
                double shadow=arrowDistance(px,py-1)-2;
                alpha+=(unsigned)(95*exp(-shadow*shadow*.23));
            }
        }
        pixels[y*size+x]=((DWORD)(alpha/16)<<24)|(color/16)*0x010101u;
    }
}
// Analytic critically damped spring. Velocity survives target changes.
static void glide(double *pos,double *velocity,double goal,double dt,double rate){
    double offset=*pos-goal,c=*velocity+rate*offset,k=exp(-rate*dt);
    *pos=goal+(offset+c*dt)*k;
    *velocity=(*velocity-rate*c*dt)*k;
}
static int runPointer(double speed){
    HANDLE input=GetStdHandle(STD_INPUT_HANDLE),output=GetStdHandle(STD_OUTPUT_HANDLE);
    HWND h=CreateWindowExW(WS_EX_TOPMOST|WS_EX_LAYERED|WS_EX_TRANSPARENT|WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW,
       L"STATIC",L"",WS_POPUP,0,0,1,1,NULL,NULL,instance,NULL);
    if(!h)return 1;
    HDC screen=GetDC(NULL),dc=CreateCompatibleDC(screen);
    int size=MulDiv(26,GetDeviceCaps(screen,LOGPIXELSX),96);
    BITMAPINFO bi={0};
    bi.bmiHeader.biSize=sizeof(BITMAPINFOHEADER);
    bi.bmiHeader.biWidth=size;bi.bmiHeader.biHeight=-size;
    bi.bmiHeader.biPlanes=1;bi.bmiHeader.biBitCount=32;
    void *bits=NULL;
    HBITMAP bmp=CreateDIBSection(screen,&bi,DIB_RGB_COLORS,&bits,NULL,0);
    if(!bmp||!dc||!bits)return 1;
    arrowPixels((DWORD*)bits,size);
    HGDIOBJ old=SelectObject(dc,bmp);
    HMODULE lib=LoadLibraryExW(L"dwmapi.dll",NULL,LOAD_LIBRARY_SEARCH_SYSTEM32);
    typedef HRESULT (WINAPI *SyncFrame)(void);
    SyncFrame sync=lib?(SyncFrame)GetProcAddress(lib,"DwmFlush"):NULL;
    LARGE_INTEGER freq,last,now;
    QueryPerformanceFrequency(&freq);QueryPerformanceCounter(&last);
    double width=GetSystemMetrics(SM_CXSCREEN)-1,height=GetSystemMetrics(SM_CYSCREEN)-1;
    double x=width*.5,y=height*.5,vx=0,vy=0,tx=x,ty=y,rate=15;
    DWORD stamp=GetTickCount(),avail,n;
    BYTE cmd[5]={0};
    BOOL moving=FALSE,visible=FALSE;
    MSG msg;
    POINT src={0},dest;
    SIZE extent={size,size};
    BLENDFUNCTION blend={AC_SRC_OVER,0,255,AC_SRC_ALPHA};
    while(GetTickCount()-stamp<45000 && !(GetAsyncKeyState(VK_ESCAPE)&0x8000)){
        while(PeekMessageW(&msg,NULL,0,0,PM_REMOVE))DispatchMessageW(&msg);
        if(!PeekNamedPipe(input,NULL,0,NULL,&avail,NULL))break;
        while(avail>=5){
            if(!ReadFile(input,cmd,5,&n,NULL)||n!=5)goto done;
            avail-=5;stamp=GetTickCount();
            unsigned px=cmd[0]+256*cmd[1],py=cmd[2]+256*cmd[3];
            if(px>10000||py>10000)goto done;
            tx=width*px/10000;ty=height*py/10000;
            double dist=hypot(tx-x,ty-y);
            rate=speed*(11+14/(1+dist/160));
            moving=TRUE;
        }
        QueryPerformanceCounter(&now);
        double dt=(double)(now.QuadPart-last.QuadPart)/freq.QuadPart;last=now;
        if(!moving){Sleep(12);continue;}
        if(dt>.04)dt=.04;
        glide(&x,&vx,tx,dt,rate);glide(&y,&vy,ty,dt,rate);
        if(hypot(tx-x,ty-y)<.45 && hypot(vx,vy)<10){
            x=tx;y=ty;vx=vy=0;moving=FALSE;
        }
        dest.x=(LONG)round(x)-MulDiv(size,4,26);
        dest.y=(LONG)round(y)-MulDiv(size,4,26);
        if(!UpdateLayeredWindow(h,screen,&dest,&extent,dc,&src,0,&blend,ULW_ALPHA))break;
        if(!visible){
            ShowWindow(h,SW_SHOWNOACTIVATE);
            SetWindowPos(h,HWND_TOPMOST,0,0,0,0,SWP_NOSIZE|SWP_NOMOVE|SWP_SHOWWINDOW|SWP_NOACTIVATE);
            visible=TRUE;
        }
        if(!moving&&!WriteFile(output,cmd+4,1,&n,NULL))break;
        if(moving&&(!sync||FAILED(sync())))Sleep(8);
    }
done:
    SelectObject(dc,old);DeleteObject(bmp);DeleteDC(dc);ReleaseDC(NULL,screen);
    DestroyWindow(h);if(lib)FreeLibrary(lib);
    return 0;
}
