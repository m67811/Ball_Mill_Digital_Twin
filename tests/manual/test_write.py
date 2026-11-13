
import snap7
import struct

# Параметры подключения к NetToPLCSim
PLC_IP = "127.0.0.1"
RACK = 0
SLOT = 1

# Адрес переменной BearingTemp
DB_NUMBER = 100
START_BYTE = 0

# Новая температура подшипника, °C
NEW_TEMPERATURE = 65.5

# Создаем S7-клиент
plc = snap7.client.Client()

try:
    # Подключаемся к виртуальному контроллеру
    plc.connect(PLC_IP, RACK, SLOT, 102)
    print("Соединение установлено.")

    # Преобразуем число REAL в 4 байта
    data = bytearray(
        struct.pack(">f", NEW_TEMPERATURE)
    )

    # Записываем значение в DB100.DBD0
    plc.db_write(DB_NUMBER, START_BYTE, data)

    print("Температура отправлена в ПЛК.")

    # Читаем значение обратно для проверки
    result = plc.db_read(DB_NUMBER, START_BYTE, 4)

    # Преобразуем байты в число REAL
    temperature = struct.unpack(">f", result)[0]

    print(f"Температура в ПЛК: {temperature:.2f} °C")

    if abs(temperature - NEW_TEMPERATURE) < 0.01:
        print("УСПЕХ! Запись и чтение работают.")
    else:
        print("Ошибка: значения не совпадают.")

except Exception as error:
    print("ОШИБКА:", error)

finally:
    plc.disconnect()
    print("Проверка завершена.")
