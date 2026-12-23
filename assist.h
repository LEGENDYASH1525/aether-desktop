// Separate click-through overlay. Positions are in 1/10000 of the primary display.
// Text arrives through a pipe, never in the process command line.
static BOOL pipeRead(void *dst, DWORD size){
    DWORD n;
    while(size){
        if(!ReadFile(GetStdHandle(STD_INPUT_HANDLE),dst,size,&n,NULL)||!n)return FALSE;
        dst=(BYTE*)dst+n;
        size-=n;
    }
    return TRUE;
}
static int markScreen(void){
    BYTE count=0; WORD xy[64]={0},len=0;
    WCHAR label[81]={0};
    if(!pipeRead(&count,1)||!count||count>32||!pipeRead(xy,count*4)||
       !pipeRead(&len,2)||len>80||!pipeRead(label,len*2)) return 1;
    const int width=GetSystemMetrics(SM_CXSCREEN),height=GetSystemMetrics(SM_CYSCREEN);
    HDC screen=GetDC(NULL);scale=GetDeviceCaps(screen,LOGPIXELSX);
    HDC canvas=CreateCompatibleDC(screen);
    HBITMAP bmp=CreateCompatibleBitmap(screen,width,height);
    HWND h=CreateWindowExW(WS_EX_LAYERED|WS_EX_TOOLWINDOW|WS_EX_TOPMOST|WS_EX_NOACTIVATE|WS_EX_TRANSPARENT,
        L"STATIC",L"",WS_POPUP,0,0,width,height,NULL,NULL,instance,NULL);
    if(!bmp||!h||!canvas)return 1;
    HGDIOBJ old=SelectObject(canvas,bmp);
    COLORREF empty=RGB(1,1,1);
    SelectObject(canvas,GetStockObject(DC_BRUSH));SelectObject(canvas,GetStockObject(DC_PEN));
    SetDCBrushColor(canvas,empty);SetDCPenColor(canvas,empty);
    Rectangle(canvas,0,0,width,height);
    HFONT face=CreateFontW(-u(14),0,0,0,600,0,0,0,DEFAULT_CHARSET,0,0,ANTIALIASED_QUALITY,0,L"Segoe UI");
    SelectObject(canvas,face);SetBkMode(canvas,TRANSPARENT);
    SetDCPenColor(canvas,RGB(197,184,255));SetTextColor(canvas,RGB(252,250,255));
    RECT used[32];
    for(int i=0;i<count;i++){
        if(xy[i*2]>10000||xy[i*2+1]>10000)return 1;
        int x=MulDiv(xy[i*2],width-1,10000), y=MulDiv(xy[i*2+1],height-1,10000);
        WCHAR number[5];StringCchPrintfW(number,5,L"%d",i+1);
        WCHAR *text=len?label:number;
        SIZE ts;GetTextExtentPoint32W(canvas,text,lstrlenW(text),&ts);
        int w=len?min(width-8,min(u(320),ts.cx+u(30))):u(27),ht=u(25);
        int left=max(1,min(width-w-2,x-w/2));
        int top=y>ht+u(12)?y-ht-u(10):min(height-ht-1,y+u(10));
        RECT r={left,top,left+w,top+ht},overlap;
        for(int j=0;j<i;j++){
            if(IntersectRect(&overlap,&used[j],&r)){
                int shift=(r.bottom+ht<height?ht+2:-ht-2);
                OffsetRect(&r,0,shift);
            }
        }
        used[i]=r;
        MoveToEx(canvas,x,y,NULL);LineTo(canvas,(r.left+r.right)/2,(r.top+r.bottom)/2);
        SetDCBrushColor(canvas,RGB(185,153,255));
        Ellipse(canvas,x-u(3),y-u(3),x+u(4),y+u(4));
        SetDCBrushColor(canvas,RGB(37,29,66));
        RoundRect(canvas,r.left,r.top,r.right,r.bottom,u(13),u(13));
        DrawTextW(canvas,text,-1,&r,DT_CENTER|DT_VCENTER|DT_SINGLELINE|DT_END_ELLIPSIS|DT_NOPREFIX);
    }
    POINT top={0}; SIZE extent={width,height};
    if(!UpdateLayeredWindow(h,screen,&top,&extent,canvas,&top,empty,NULL,ULW_COLORKEY))return 1;
    SetWindowPos(h,HWND_TOPMOST,0,0,width,height,SWP_NOACTIVATE|SWP_SHOWWINDOW);
    DWORD n,begin=GetTickCount();MSG msg;
    WriteFile(GetStdHandle(STD_OUTPUT_HANDLE),"ready\n",6,&n,NULL);
    while(GetTickCount()-begin<(len?6200:24000)&&!(GetAsyncKeyState(VK_ESCAPE)&0x8000)){
        while(PeekMessageW(&msg,NULL,0,0,PM_REMOVE))DispatchMessageW(&msg);
        if(!PeekNamedPipe(GetStdHandle(STD_INPUT_HANDLE),NULL,0,NULL,&n,NULL))break;
        Sleep(40);
    }
    DestroyWindow(h);SelectObject(canvas,old);DeleteDC(canvas);DeleteObject(face);DeleteObject(bmp);ReleaseDC(NULL,screen);
    return 0;
}

// Only the listed keyboard actions exist. No user-supplied virtual key codes.
static const char* shortcut(LPCSTR verb){
    struct binding {const char* name;WORD mod,key;};
    const struct binding shortcuts[]={
        {"play",0,VK_MEDIA_PLAY_PAUSE},{"next",0,VK_MEDIA_NEXT_TRACK},{"previous",0,VK_MEDIA_PREV_TRACK},
        {"mute",0,VK_VOLUME_MUTE},{"louder",0,VK_VOLUME_UP},{"quieter",0,VK_VOLUME_DOWN},
        {"new-tab",VK_CONTROL,'T'},{"next-tab",VK_CONTROL,VK_NEXT},{"previous-tab",VK_CONTROL,VK_PRIOR},
        {"back",VK_MENU,VK_LEFT},{"forward",VK_MENU,VK_RIGHT},{"refresh",VK_CONTROL,'R'},
        {"zoom-in",VK_CONTROL,VK_OEM_PLUS},{"zoom-out",VK_CONTROL,VK_OEM_MINUS},{"zoom-reset",VK_CONTROL,'0'},
        {"page-up",0,VK_PRIOR},{"page-down",0,VK_NEXT},{"top",VK_CONTROL,VK_HOME},{"bottom",VK_CONTROL,VK_END}
    };
    HWND targetWin=GetForegroundWindow();
    if(!targetWin)return "blocked";
    if((GetAsyncKeyState(VK_CONTROL)|GetAsyncKeyState(VK_MENU)|GetAsyncKeyState(VK_SHIFT)|
        GetAsyncKeyState(VK_ESCAPE)|GetAsyncKeyState(VK_LWIN)|GetAsyncKeyState(VK_RWIN))&0x8000)return "blocked";
    WCHAR title[256]={0},name[MAX_PATH]={0};
    GetWindowTextW(targetWin,title,ARRAYSIZE(title));
    DWORD pid=0,size=ARRAYSIZE(name);
    GetWindowThreadProcessId(targetWin,&pid);
    HANDLE process=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid);
    if(process){QueryFullProcessImageNameW(process,0,name,&size);CloseHandle(process);}
    WCHAR* leaf=wcsrchr(name,L'\\');leaf=leaf?leaf+1:name;
    BOOL browser=!lstrcmpiW(leaf,L"chrome.exe")||!lstrcmpiW(leaf,L"msedge.exe")||
        !lstrcmpiW(leaf,L"brave.exe")||!lstrcmpiW(leaf,L"firefox.exe");
    BOOL ours=!wcsncmp(title,L"Aether",6)||!lstrcmpiW(leaf,L"Aether.exe");
    for(int i=0;i<(int)ARRAYSIZE(shortcuts);i++){
        struct binding b=shortcuts[i];
        if(lstrcmpA(verb,b.name))continue;
        if(i>=6&&(!browser||ours))return "focusBrowser";
        INPUT inputs[4]={0};int n=0;
        if(b.mod){inputs[n].type=INPUT_KEYBOARD;inputs[n++].ki.wVk=b.mod;}
        inputs[n].type=INPUT_KEYBOARD;inputs[n].ki.wVk=b.key;
        if(b.key==VK_NEXT||b.key==VK_PRIOR||b.key==VK_LEFT||b.key==VK_RIGHT||b.key==VK_HOME||b.key==VK_END||i<6)inputs[n].ki.dwFlags=KEYEVENTF_EXTENDEDKEY;
        n++;inputs[n]=inputs[n-1];inputs[n++].ki.dwFlags|=KEYEVENTF_KEYUP;
        if(b.mod){inputs[n]=inputs[0];inputs[n++].ki.dwFlags=KEYEVENTF_KEYUP;}
        if(GetForegroundWindow()!=targetWin)return "blocked";
        return SendInput(n,inputs,sizeof(INPUT))==(UINT)n?"shortcutSent":"blocked";
    }
    BOOL vertical=!lstrcmpA(verb,"up")||!lstrcmpA(verb,"down");
    if(!vertical&&lstrcmpA(verb,"left")&&lstrcmpA(verb,"right"))return "blocked";
    if(ours)return "focusApp";
    RECT r;if(!GetClientRect(targetWin,&r))return "blocked";
    POINT p={r.right/2,r.bottom/2};ClientToScreen(targetWin,&p);
    HWND child=WindowFromPoint(p);
    if(!child||GetAncestor(child,GA_ROOT)!=targetWin||GetForegroundWindow()!=targetWin)return "blocked";
    int amount=(!lstrcmpA(verb,"up")||!lstrcmpA(verb,"right"))?WHEEL_DELTA:-WHEEL_DELTA;
    for(int i=0;i<3;i++){
        if(GetForegroundWindow()!=targetWin||GetAsyncKeyState(VK_ESCAPE)&0x8000)return "cancelled";
        if(!PostMessageW(child,vertical?WM_MOUSEWHEEL:WM_MOUSEHWHEEL,MAKEWPARAM(0,amount),MAKELPARAM(p.x,p.y)))return "blocked";
        Sleep(35);
    }
    return "scrollSent";
}
static int sendShortcut(LPCSTR verb){
    const char* r=shortcut(verb);DWORD written;
    return WriteFile(GetStdHandle(STD_OUTPUT_HANDLE),r,lstrlenA(r),&written,NULL)?0:1;
}
