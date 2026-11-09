# Учебный цифровой двойник шаровой мельницы

3D-модель мельницы на React и Three.js соединяется с виртуальным контроллером S7-1200 через Python Snap7, NetToPLCSim и S7-PLCSIM V17. Фоновый процесс Node.js рассчитывает движение барабана и шаров, поэтому значения могут обновляться, пока открыто окно TIA Portal.

## Что необходимо на учебном компьютере

- Windows, TIA Portal V17 и S7-PLCSIM V17.
- NetToPLCSim, настроенный для связи с виртуальным ПЛК: [пошаговая инструкция](NETTOPLCSIM.md).
- Python 3.11 (проверено с 3.11.9) и Node.js 24 (проверено с 24.13.0), Git.
- Архив проекта TIA Portal с программой и блоками DB100/DB101: [Ball_Mill_Digital_Twin.zap17](Ball_Mill_Digital_Twin.zap17).

Программы Siemens и NetToPLCSim в репозиторий не входят и устанавливаются отдельно.

## Подготовка и запуск

1. Клонируйте репозиторий в подходящую папку, например:

   ```powershell
   git clone https://github.com/m67811/Ball_Mill_Digital_Twin.git C:\Ball_Mill_Digital_Twin
   cd C:\Ball_Mill_Digital_Twin
   ```

2. Установите зависимости Python и интерфейса:

   ```powershell
   py -m pip install -r requirements.txt
   cd mill-3d
   npm ci
   cd ..
   ```

3. В TIA Portal V17 выберите **Project → Retrieve**, откройте `Ball_Mill_Digital_Twin.zap17` и восстановите проект в отдельную папку. Загрузите программу в S7-PLCSIM и настройте NetToPLCSim по [инструкции](NETTOPLCSIM.md), используя файл `PLC_BallMill.ini`. В существующей конфигурации Snap7 подключается к `127.0.0.1:102`, Rack `0`, Slot `1`.
4. Запустите `start_plc_bridge.bat` и оставьте окно открытым. Мост запустит фоновую физическую модель.
5. Запустите `start_mill_3d.bat` и откройте адрес, указанный Vite, обычно `http://localhost:5173/`. В панели «ПЛК» подключитесь к контроллеру и подайте `MotorReady`, затем используйте кнопки «Пуск» и «Стоп».

Дополнительные сведения: [настройка NetToPLCSim](NETTOPLCSIM.md), [подключение ПЛК](PLC_CONNECTION.md), [модель мелющей загрузки](mill-3d/docs/grinding-media.md).

## Обмен с ПЛК

| Адрес | Переменная | Направление |
| --- | --- | --- |
| DB100.DBD0 | `BearingTemp` REAL | ПЛК → интерфейс |
| DB100.DBX4.0 | `MotorReady` BOOL | интерфейс → ПЛК |
| DB100.DBX4.1 | `StartCmd` BOOL | интерфейс → ПЛК, импульс |
| DB100.DBX4.2 | `StopCmd` BOOL | интерфейс → ПЛК, импульс |
| DB100.DBD6 | `MillSpeedRPM` REAL | модель → ПЛК |
| DB100.DBD10 | `MillAngleDeg` REAL | модель → ПЛК |
| DB101.DBX0.0 | `MotorStart` BOOL | ПЛК → модель |

Адреса должны совпадать с проектом TIA; блоки должны быть доступны по абсолютным адресам для Snap7. Не запускайте `mill_dynamics.py` одновременно с мостом: оба процесса записывают скорость и угол в DB100. Остальные `test_*.py` в корне — учебные скрипты; некоторые из них изменяют данные виртуального ПЛК.

Модель и её параметры являются учебными и не калиброваны для управления промышленной установкой.
