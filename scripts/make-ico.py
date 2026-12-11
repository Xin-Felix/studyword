#!/usr/bin/env python3
"""把 PNG 打包成 Windows 的 .ico（每个尺寸内嵌 PNG，Windows Vista 及以后都支持）。

用法：python3 scripts/make-ico.py <源 PNG> <输出 .ico> <尺寸,尺寸,...>
缩放用 macOS 自带的 sips，所以只能在 macOS 上运行；生成的 .ico 提交进仓库，Windows 上打包时不需要再生成。
"""
import struct
import subprocess
import sys
import tempfile
from pathlib import Path


def resize(src: Path, size: int, out_dir: Path) -> bytes:
    out = out_dir / f'{size}.png'
    subprocess.run(['sips', '-z', str(size), str(size), str(src), '--out', str(out)], check=True, capture_output=True)
    return out.read_bytes()


def main() -> None:
    src, dst, sizes = Path(sys.argv[1]), Path(sys.argv[2]), [int(s) for s in sys.argv[3].split(',')]
    with tempfile.TemporaryDirectory() as tmp:
        images = [(s, resize(src, s, Path(tmp))) for s in sizes]
    # ICONDIR：保留位 0，类型 1（图标），数量
    header = struct.pack('<HHH', 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries, blobs = b'', b''
    for size, png in images:
        dim = 0 if size >= 256 else size  # 0 表示 256
        # ICONDIRENTRY：宽、高、调色板数、保留、色彩平面、位深、数据长度、数据偏移
        entries += struct.pack('<BBBBHHII', dim, dim, 0, 0, 1, 32, len(png), offset + len(blobs))
        blobs += png
    dst.write_bytes(header + entries + blobs)
    print(f'{dst}  {dst.stat().st_size} bytes  尺寸 {sizes}')


if __name__ == '__main__':
    main()
