#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objbase.h>
#include <wincred.h>
#include <strsafe.h>
#include "assets.h"

static WCHAR key[512];
static WCHAR root[MAX_PATH];
static HINSTANCE instance;
#include "control.h"
#include "assist.h"

static WCHAR target[] = L"AetherDesktop/Gemini";
static BOOL saved = FALSE;

// No secret is prefilled into the edit control. Fetch it only on launch.
static BOOL readSaved(BOOL load) {
    PCREDENTIALW c = NULL;
    if (!CredReadW(target, CRED_TYPE_GENERIC, 0, &c)) return FALSE;
    DWORD n = c->CredentialBlobSize;
    BOOL ok = c->CredentialBlob && n && n < sizeof key && n % sizeof(WCHAR) == 0;
    if (load && ok) {
        CopyMemory(key, c->CredentialBlob, n);
        key[n/sizeof(WCHAR)] = 0;
        ok = (size_t)lstrlenW(key) * sizeof(WCHAR) == n;
        if (!ok) SecureZeroMemory(key, sizeof key);
    }
    if (c->CredentialBlob) SecureZeroMemory(c->CredentialBlob, n);
    CredFree(c);
    return ok;
}

static BOOL writeSaved(void) {
    CREDENTIALW c = {0};
    c.Type = CRED_TYPE_GENERIC;
    c.TargetName = target;
    c.UserName = L"Gemini";
    c.Persist = CRED_PERSIST_LOCAL_MACHINE;
    c.CredentialBlob = (LPBYTE)key;
    c.CredentialBlobSize = (DWORD)(lstrlenW(key) * sizeof(WCHAR));
    if (!c.CredentialBlobSize || !CredWriteW(&c, 0)) return FALSE;
    WCHAR expected[ARRAYSIZE(key)];
    CopyMemory(expected,key,sizeof key);
    BOOL verified=readSaved(TRUE) && !lstrcmpW(expected,key);
    SecureZeroMemory(expected,sizeof expected);
    return verified;
}

static void showOptions(HWND dlg) {
    CheckDlgButton(dlg, 201, saved ? BST_CHECKED : BST_UNCHECKED);
    EnableWindow(GetDlgItem(dlg, 202), saved);
    SetDlgItemTextW(dlg, 403, saved ?
        L"Saved on this PC. Leave blank to reuse your key or enter a replacement." :
        L"Leave blank for local tools. Gemini usage may cost money. Hold Shift at launch to edit settings.");
}

static HBRUSH panel,fieldBg;
static HFONT heading;
static void styleSetup(HWND d) {
    panel=CreateSolidBrush(RGB(17,17,28));
    fieldBg=CreateSolidBrush(RGB(37,36,54));
    HDC dc=GetDC(d);
    heading=CreateFontW(-MulDiv(16,GetDeviceCaps(dc,LOGPIXELSY),72),0,0,0,600,0,0,0,DEFAULT_CHARSET,0,0,CLEARTYPE_QUALITY,0,L"Segoe UI");
    ReleaseDC(d,dc);
    SendDlgItemMessageW(d,401,WM_SETFONT,(WPARAM)heading,TRUE);
    HMODULE dw=LoadLibraryExW(L"dwmapi.dll",NULL,LOAD_LIBRARY_SEARCH_SYSTEM32);
    if(dw){
        typedef HRESULT(WINAPI *SetAttr)(HWND,DWORD,LPCVOID,DWORD);
        SetAttr set=(SetAttr)GetProcAddress(dw,"DwmSetWindowAttribute");
        BOOL dark=TRUE;
        if(set)set(d,20,&dark,sizeof dark);
        FreeLibrary(dw);
    }
}
static INT_PTR drawSetupButton(DRAWITEMSTRUCT *b){
    BOOL primary=b->CtlID==IDOK,down=b->itemState&ODS_SELECTED;
    HDC dc=b->hDC;
    RECT r=b->rcItem;
    WCHAR label[64];
    GetWindowTextW(b->hwndItem,label,64);
    FillRect(dc,&r,panel);
    HBRUSH bg=CreateSolidBrush(primary?(down?RGB(161,139,239):RGB(196,178,255)):(down?RGB(64,61,87):RGB(39,38,57)));
    HGDIOBJ old=SelectObject(dc,bg),pen=SelectObject(dc,GetStockObject(NULL_PEN));
    RoundRect(dc,0,0,r.right,r.bottom,14,14);
    SelectObject(dc,pen);SelectObject(dc,old);DeleteObject(bg);
    SetBkMode(dc,TRANSPARENT);
    SetTextColor(dc,primary?RGB(25,19,45):(b->itemState&ODS_DISABLED?RGB(137,133,158):RGB(234,230,255)));
    DrawTextW(dc,label,-1,&r,DT_CENTER|DT_VCENTER|DT_SINGLELINE);
    if(b->itemState&ODS_FOCUS){InflateRect(&r,-4,-4);DrawFocusRect(dc,&r);}
    return TRUE;
}

static INT_PTR CALLBACK setup(HWND dlg, UINT msg, WPARAM w, LPARAM l) {
    (void)l;
    switch (msg) {
    case WM_CTLCOLORDLG:return (INT_PTR)panel;
    case WM_CTLCOLORSTATIC:
    case WM_CTLCOLORBTN:
    case WM_CTLCOLOREDIT:{
        int id=GetDlgCtrlID((HWND)l);
        SetTextColor((HDC)w,id==402||id==403?RGB(183,179,207):RGB(245,243,255));
        SetBkColor((HDC)w,id==200?RGB(37,36,54):RGB(17,17,28));
        return (INT_PTR)(id==200?fieldBg:panel);
    }
    case WM_DRAWITEM:return drawSetupButton((DRAWITEMSTRUCT*)l);
    case WM_DESTROY:DeleteObject(panel);DeleteObject(fieldBg);DeleteObject(heading);break;
    case WM_INITDIALOG:
        styleSetup(dlg);
        saved = readSaved(FALSE);
        showOptions(dlg);
        SendDlgItemMessageW(dlg, 200, EM_SETLIMITTEXT, ARRAYSIZE(key)-1, 0);
        SendMessageW(dlg, WM_SETICON, ICON_SMALL,
                     (LPARAM)LoadIconW(instance, MAKEINTRESOURCEW(1)));
        return TRUE;
    case WM_COMMAND:
        if (LOWORD(w) == 202 && saved) {
            if (!CredDeleteW(target, CRED_TYPE_GENERIC, 0) && GetLastError()!=ERROR_NOT_FOUND) {
                MessageBoxW(dlg,L"Windows could not delete the saved key.",L"Aether",MB_ICONERROR);
                return TRUE;
            }
            saved = FALSE;
            SetDlgItemTextW(dlg,200,L"");
            showOptions(dlg);
            return TRUE;
        }
        if (LOWORD(w) == IDOK) {
            BOOL remember = IsDlgButtonChecked(dlg,201)==BST_CHECKED;
            GetDlgItemTextW(dlg, 200, key, ARRAYSIZE(key));
            if (remember && key[0]) {
                if (!writeSaved()) {
                    SecureZeroMemory(key,sizeof key);
                    MessageBoxW(dlg,L"Windows could not save this key. Uncheck Remember to use it once.",L"Aether",MB_ICONWARNING);
                    return TRUE;
                }
            } else if (remember && saved && !readSaved(TRUE)) {
                MessageBoxW(dlg,L"Cannot read the saved key. Enter it again or uncheck Remember.",L"Aether",MB_ICONWARNING);
                return TRUE;
            }
            SetDlgItemTextW(dlg, 200, L"");
            EndDialog(dlg, IDOK);
            return TRUE;
        }
        if (LOWORD(w) == IDCANCEL) {
            EndDialog(dlg, IDCANCEL);
            return TRUE;
        }
        break;
    case WM_CLOSE:
        EndDialog(dlg, IDCANCEL);
        return TRUE;
    }
    return FALSE;
}

static int errorBox(LPCWSTR message) {
    SecureZeroMemory(key, sizeof key);
    MessageBoxW(NULL, message, L"Aether Desktop", MB_ICONERROR | MB_OK);
    return 1;
}

// Use the normal system Node installation or an absolute, configured PATH entry.
// Never look for an executable beside the download or in the working directory.
static BOOL nodePath(WCHAR *out) {
    WCHAR folder[MAX_PATH];
    DWORD n = GetEnvironmentVariableW(L"ProgramFiles", folder, MAX_PATH);
    if (n && n < MAX_PATH &&
        SUCCEEDED(StringCchPrintfW(out, MAX_PATH, L"%s\\nodejs\\node.exe", folder)) &&
        GetFileAttributesW(out) != INVALID_FILE_ATTRIBUTES) return TRUE;
    WCHAR path[32768];
    n = GetEnvironmentVariableW(L"PATH", path, ARRAYSIZE(path));
    if (!n || n >= ARRAYSIZE(path)) return FALSE;
    WCHAR *p = path;
    while (*p) {
        WCHAR *end = p;
        while (*end && *end != L';') ++end;
        BOOL more = *end != 0;
        *end = 0;
        if (*p && p[1]==L':' && p[2]==L'\\' &&
            SUCCEEDED(StringCchPrintfW(out, MAX_PATH, L"%s\\node.exe", p)) &&
            GetFileAttributesW(out) != INVALID_FILE_ATTRIBUTES) return TRUE;
        if (!more) break;
        p = end + 1;
    }
    return FALSE;
}

static BOOL makeRoot(void) {
    WCHAR temp[MAX_PATH], id[40];
    GUID nonce;
    DWORD n = GetTempPathW(MAX_PATH, temp);
    if (!n || n > MAX_PATH-90 || FAILED(CoCreateGuid(&nonce)) ||
        !StringFromGUID2(&nonce, id, ARRAYSIZE(id))) return FALSE;
    if (FAILED(StringCchPrintfW(root, MAX_PATH, L"%sAether-%s", temp, id))) return FALSE;
    return CreateDirectoryW(root, NULL);
}

static BOOL unpack(void) {
    WCHAR file[MAX_PATH];
    if (FAILED(StringCchPrintfW(file,MAX_PATH,L"%s\\ui",root)) ||
        !CreateDirectoryW(file,NULL)) return FALSE;
    for (size_t i=0; i<ARRAYSIZE(assets); i++) {
        if (FAILED(StringCchPrintfW(file,MAX_PATH,L"%s\\%s",root,assets[i].path))) return FALSE;
        HANDLE f=CreateFileW(file,GENERIC_WRITE,0,NULL,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,NULL);
        if (f==INVALID_HANDLE_VALUE) return FALSE;
        DWORD wrote=0;
        BOOL ok=WriteFile(f,assets[i].bytes,assets[i].len,&wrote,NULL);
        CloseHandle(f);
        if (!ok || wrote!=assets[i].len) return FALSE;
    }
    return TRUE;
}

static void cleanup(void) {
    WCHAR file[MAX_PATH];
    for (size_t i=0; i<ARRAYSIZE(assets); i++)
        if (SUCCEEDED(StringCchPrintfW(file,MAX_PATH,L"%s\\%s",root,assets[i].path)))
            DeleteFileW(file);
    if (SUCCEEDED(StringCchPrintfW(file,MAX_PATH,L"%s\\ui",root))) RemoveDirectoryW(file);
    RemoveDirectoryW(root);
}

int WINAPI WinMain(HINSTANCE current, HINSTANCE prev, LPSTR args, int show) {
    (void)prev; (void)args; (void)show;
    instance=current;
    SetProcessDPIAware();
    if(lstrcmpA(args,"--bar")==0)return runBar();
    if(lstrcmpA(args,"--marks")==0)return markScreen();
    if(!strncmp(args,"--control ",10))return sendShortcut(args+10);
    if(lstrcmpA(args,"--pointer")==0)return runPointer(1.0);
    if(lstrcmpA(args,"--pointer-slow")==0)return runPointer(0.58);
    if(lstrcmpA(args,"--pointer-fast")==0)return runPointer(1.65);
    WCHAR node[MAX_PATH], launcher[1024], line[1500];
    DWORD len=GetModuleFileNameW(NULL,launcher,ARRAYSIZE(launcher));
    if(!len||len>=ARRAYSIZE(launcher))return errorBox(L"Move Aether to a shorter path.");
    if (!nodePath(node))
        return errorBox(L"Install Node.js 24 or newer from nodejs.org and restart Aether.");
    BOOL settings = lstrcmpiA(args,"--settings")==0 || (GetAsyncKeyState(VK_SHIFT)&0x8000);
    if (settings || !readSaved(TRUE)) {
    INT_PTR result=DialogBoxParamW(current,MAKEINTRESOURCEW(101),NULL,setup,0);
    if (result==-1) return errorBox(L"Could not open the startup window.");
    if (result!=IDOK) return 0;
    }
    if (!makeRoot()) return errorBox(L"Could not create a temporary app folder.");
    if (!unpack()) {
        cleanup();
        return errorBox(L"Could not prepare the app files.");
    }
    STARTUPINFOW si={0};
    PROCESS_INFORMATION pi={0};
    si.cb=sizeof(si);
    StringCchPrintfW(line,ARRAYSIZE(line),L"\"%s\" server.mjs --desktop \"%s\"",node,launcher);
    SetEnvironmentVariableW(L"NODE_OPTIONS",NULL);
    SetEnvironmentVariableW(L"GOOGLE_API_KEY",NULL);
    SetEnvironmentVariableW(L"GEMINI_API_KEY",NULL);
    BOOL started=(!key[0] || SetEnvironmentVariableW(L"GEMINI_API_KEY",key)) &&
        CreateProcessW(node,line,NULL,NULL,FALSE,CREATE_NO_WINDOW,NULL,root,&si,&pi);
    SecureZeroMemory(key,sizeof key);
    SetEnvironmentVariableW(L"GEMINI_API_KEY",NULL);
    DWORD code=1;
    if (started) {
        CloseHandle(pi.hThread);
        WaitForSingleObject(pi.hProcess,INFINITE);
        GetExitCodeProcess(pi.hProcess,&code);
        CloseHandle(pi.hProcess);
    }
    cleanup();
    if (code) return errorBox(L"Aether could not run. Check Node.js 24+ and Edge, Chrome or Brave are installed.");
    return 0;
}
