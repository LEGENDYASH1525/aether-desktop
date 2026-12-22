// Small native window used by the packaged launcher. Anonymous pipes carry only
// the same flags and actions used by the PowerShell interface in source mode.
#include <wincrypt.h>

static HWND entry;
static WNDPROC savedEdit;
static HANDLE hIn, hOut;
static HFONT font;
static HBRUSH surface;
static int active, reviewing, motion=1, loud, phase;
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
        motion=state[2]=='1'; loud=state[3]=='1';
        ShowWindow(entry,(active||reviewing)?SW_HIDE:SW_SHOWNOACTIVATE);
    }
    if(motion)phase=(phase+(active?3:1))%24;
    InvalidateRect(win,NULL,FALSE);
}
static LRESULT CALLBACK barProc(HWND win,UINT m,WPARAM w,LPARAM l){
    switch(m){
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
    case WM_TIMER: pollFlags(win);return 0;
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
            DrawTextW(dc,reviewing?L"Review in Aether":L"Session active",-1,&label,DT_SINGLELINE|DT_VCENTER);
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
    case WM_DESTROY:KillTimer(win,1);PostQuitMessage(0);return 0;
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
      WS_POPUP|WS_CLIPCHILDREN,area.right-u(254),area.top+u(14),u(240),u(36),NULL,NULL,instance,NULL);
    if(!win)return 1;
    SetWindowRgn(win,CreateRoundRectRgn(0,0,u(240)+1,u(36)+1,u(36),u(36)),TRUE);
    // Force the actual popup visible even with a hidden console launcher.
    ShowWindow(win,SW_SHOWNOACTIVATE);
    SetWindowPos(win,HWND_TOPMOST,0,0,0,0,SWP_NOSIZE|SWP_NOMOVE|SWP_SHOWWINDOW|SWP_NOACTIVATE);
    UpdateWindow(win);
    if(!IsWindowVisible(win))return 1;
    emitLine(win,"ready\n");
    MSG msg;
    while(GetMessageW(&msg,NULL,0,0)>0){
        TranslateMessage(&msg);DispatchMessageW(&msg);
    }
    DeleteObject(surface);DeleteObject(font);
    return 0;
}
