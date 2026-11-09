
import snap7
import struct

# Параметры подключения
PLC_IP = "127.0.0.1"
RACK = 0
SLOT = 1

# Адрес датчика температуры подшипника
DB_NUMBER = 100
START_BYTE = 0
DATA_SIZE = 4  # REAL занимает 4 байта

# Создаем S7-клиент
plc = snap7.client.Client()

try:
    # Подключаемся через NetToPLCSim
    plc.connect(PLC_IP, RACK, SLOT, 102)

    print("Соединение установлено.")

    # Читаем 4 байта из DB100.DBD0
    data = plc.db_read(
        DB_NUMBER,
        START_BYTE,
        DATA_SIZE
    )

    # Преобразуем байты в число REAL
    temperature = struct.unpack(">f", data)[0]

    # Выводим значение
    print("Датчик: BearingTemp")
    print(f"Температура подшипника: {temperature:.2f} °C")

except Exception as error:
    print("Ошибка:", error)

finally:
    plc.disconnect()
