# Dukdik Badminton

## ทดสอบหน้า matches ด้วย Docker

ต้องติดตั้งและเปิด Docker Desktop ก่อน จากโฟลเดอร์โปรเจกต์รัน:

```bash
docker compose up --build -d
docker compose logs -f matches-watch
```

คำสั่งแรกจะ build image และเริ่มทดสอบ Playwright ต่อเนื่อง ส่วนคำสั่งที่สองใช้ดู log แบบสด การกด `Ctrl+C` ในหน้าดู log จะไม่หยุด container

แต่ละรอบเปิดหน้า `matches.html` ตรวจการโหลดข้อมูล การค้นหา และปุ่มดาวน์โหลด JSON เมื่อผ่านจะเว้น 1 วินาทีก่อนรอบถัดไป หากไม่ผ่านจะพัก 60 วินาทีก่อนลองใหม่ การทดสอบอ่าน `matches` และ `players` จาก Firestore จริงทุกครั้ง แต่ไม่เขียนหรือแก้ไขข้อมูล

หยุดและนำ container ออกด้วย:

```bash
docker compose down
```

การทดสอบซ้ำจะอ่านเอกสารจาก Firestore ทุกครั้ง จึงอาจใช้โควตาหรือมีค่าใช้จ่ายตามปริมาณข้อมูลและการตั้งค่า Firebase
