# OPPO OTA 直链探针结果

生成的运行：https://github.com/bin777707/Yanggu/actions/runs/53190462449

## HEAD
```
--- HEAD ---
HTTP/1.1 200 OK
Server: openresty
Date: Fri, 01 Jan 2027 19:49:45 GMT
Content-Type: application/octet-stream
Content-Length: 6742233748
Connection: keep-alive
Accept-Ranges: bytes
Content-Transfer-Encoding: binary
ETag: "6e6b5341685a6e32762d4962515478334d556a4a51746c6771437a35-804"
Last-Modified: Wed, 15 Nov 2023 01:29:04 GMT
Vary: Origin,Access-Control-Request-Method,Access-Control-Request-Headers
X-Bill: Tbl:gauss-in-south-prod;FileType:0
X-Log: redis.g/404;v8.grt.ClusterDefault;v8.r.opget.ClusterDefault;rs1.sel:3;rwro.getv:3;redis.s;S3APIv2:98
X-Reqid: CZwFAFLgD3zCu_YY
X-Uid: 10176
x-amz-request-id: CZwFAFLgD3zCu_YY
Age: 1440
Ctl-Cache-Status: HIT from ha-xinyang3-ca06, HIT from sd-jinan11-ca117
Request-Id: d2616b380359968a47baaa507a9fb950
X-IP-Source: 4cb2b356b598ca96d5297afa558bd372

```
## Range
```
HTTP/1.1 206 Partial Content
Content-Length: 1
Accept-Ranges: bytes
Content-Range: bytes 0-0/6742233748
http=206 size=1 time=1.920377
HTTP/1.1 206 Partial Content
Content-Length: 1048576
Accept-Ranges: bytes
Content-Range: bytes 0-1048575/6742233748
http=206 size=1048576 speed=535888B/s time=1.956706
content-length=6742233748
HTTP/1.1 206 Partial Content
Content-Length: 1048576
Accept-Ranges: bytes
Content-Range: bytes 6741185172-6742233747/6742233748
http=206 size=1048576 speed=537788B/s time=1.949794
```
## 内容判断
```
--- 文件头 64 字节 ---
00000000: 504b 0304 0a00 0008 0000 0000 213a 5e07  PK..........!:^.
00000010: 674c e103 0000 e103 0000 1d00 0a00 4d45  gL............ME
00000020: 5441 2d49 4e46 2f63 6f6d 2f61 6e64 726f  TA-INF/com/andro
00000030: 6964 2f6d 6574 6164 6174 61fe ca00 0035  id/metadata....5
--- 文件尾 64 字节 ---
00000000: 5958 8231 e277 e9ed 8652 45c2 3336 ae9e  YX.1.w...RE.36..
00000010: 0b4d 8e14 f481 721c 2ea4 6087 a97a b35a  .M....r...`..z.Z
00000020: 84b0 5e80 ce4b 1b7f 6094 076a d1c3 a655  ..^..K..`..j...U
00000030: 3824 cdb6 49d7 923d 2743 f805 ffff 0a06  8$..I..='C......
--- 头 1MiB 内的 zip / payload 签名 ---
504b0304: 3
504b0506: 0
43724155: 1
--- 尾部 1MiB 内的 EOCD 签名计数 ---
1
--- 尾部 1MiB 内可读字符串（前 40 条）---
/B$7:@a
XEOl.j
I Dh&[ee
`1nn4+
H0pcQCq|
rv[a0r_
<)b&?TU
;(U3iZ#
dmiE#9
t/~U[c"
]q4{^K
7J.<mT
fF#rff
g7FL-`
z|h;UW`
C-m'z3m
C'\W25
vbo~~k
_X9qQIQ?C
CYPGcm
~qP@9j	
?3Jw6R
]cNCz|4
~<Nt^JP
C]SA:P
iIJ4x)
RkZW0!X"
]]3B8e
4vPtid
*$-ct@0W
d+d	o>
dGui1`O
x~1'\6
S'NO$X`*
?bY0'\Y
:\eU?T?F
K_!gI-
!1NdEY
Ne59&!'
vN0Lv^+
```
