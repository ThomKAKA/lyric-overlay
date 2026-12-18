"""跟随 Spotify 拉起悬浮层，供计划任务调用。

必须用 pythonw.exe 运行：控制台解释器会让任务计划程序每次触发都分配一个可见窗口。
"""

import ctypes
import subprocess
import sys
from pathlib import Path

TH32CS_SNAPPROCESS = 0x00000002
INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value
MAX_PATH = 260


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [
        ("dwSize", ctypes.c_uint32),
        ("cntUsage", ctypes.c_uint32),
        ("th32ProcessID", ctypes.c_uint32),
        ("th32DefaultHeapID", ctypes.c_size_t),
        ("th32ModuleID", ctypes.c_uint32),
        ("cntThreads", ctypes.c_uint32),
        ("th32ParentProcessID", ctypes.c_uint32),
        ("pcPriClassBase", ctypes.c_int32),
        ("dwFlags", ctypes.c_uint32),
        ("szExeFile", ctypes.c_wchar * MAX_PATH),
    ]


def running_image_names():
    kernel32 = ctypes.windll.kernel32
    snapshot = kernel32.CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
    if snapshot == INVALID_HANDLE_VALUE:
        return set()
    entry = PROCESSENTRY32W()
    entry.dwSize = ctypes.sizeof(PROCESSENTRY32W)
    names = set()
    try:
        probe = kernel32.Process32FirstW
        alive = probe(snapshot, ctypes.byref(entry))
        while alive:
            names.add(entry.szExeFile.lower())
            alive = kernel32.Process32NextW(snapshot, ctypes.byref(entry))
    finally:
        kernel32.CloseHandle(snapshot)
    return names


def main():
    names = running_image_names()
    if "spotify.exe" not in names:
        return 0
    if "lyricoverlay.exe" in names:
        return 0

    exe = Path(__file__).resolve().parent.parent / "release" / "LyricOverlay" / "LyricOverlay.exe"
    if not exe.is_file():
        return 1

    with open("NUL", "ab") as sink:
        subprocess.Popen([str(exe)], cwd=str(exe.parent), stdout=sink, stderr=sink, close_fds=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
