
import snap7
import time

# Параметры подключения
PLC_IP = "127.0.0.1"
RACK = 0
SLOT = 1

# Создаем клиент Siemens S7
plc = snap7.client.Client()

try:
    # Подключение через NetToPLCSim
    plc.connect(PLC_IP, RACK, SLOT, 102)

    print("Соединение с S7-1200 установлено.")

    # ШАГ 1. Читаем байт DB100.DBB4
    data = bytearray(plc.db_read(100, 4, 1))

    # Устанавливаем первый бит (DBX4.0) в TRUE
    # Остальные биты оставляем без изменений
    data[0] |= 0b00000001

    # Записываем MotorReady = TRUE
    plc.db_write(100, 4, data)

    print("MotorReady = TRUE")
    print("Сигнал готовности отправлен в ПЛК.")

    # Даем контроллеру время выполнить OB1
    time.sleep(0.5)

    # ШАГ 2. Читаем команду MotorStart
    # Адрес: DB101.DBX0.0
    result = plc.db_read(101, 0, 1)

    # Выделяем первый бит
    motor_start = bool(result[0] & 0b00000001)

    print(f"MotorStart = {motor_start}")

    if motor_start:
        print("УСПЕХ! ПЛК сформировал команду запуска.")
    else:
        print("Команда запуска пока отсутствует.")

except Exception as error:
    print("ОШИБКА:", error)

finally:
    plc.disconnect()
    print("Проверка завершена.")
