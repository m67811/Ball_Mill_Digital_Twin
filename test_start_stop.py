
import snap7
import time

# Параметры подключения
PLC_IP = "127.0.0.1"
RACK = 0
SLOT = 1

# Адреса блоков данных
DB_INPUTS = 100
DB_OUTPUTS = 101

# Время ожидания реакции ПЛК
DELAY = 0.5

plc = snap7.client.Client()


# Функция передачи команд в PLC
def set_inputs(ready, start, stop):

    # Читаем байт DB100.DBB4
    data = bytearray(plc.db_read(DB_INPUTS, 4, 1))

    # Сохраняем остальные биты
    data[0] &= 0b11111000

    # Бит 0: MotorReady
    if ready:
        data[0] |= 0b00000001

    # Бит 1: StartCmd
    if start:
        data[0] |= 0b00000010

    # Бит 2: StopCmd
    if stop:
        data[0] |= 0b00000100

    # Записываем команды
    plc.db_write(DB_INPUTS, 4, data)


# Функция чтения MotorStart
def get_motor_status():

    # Читаем DB101.DBX0.0
    data = plc.db_read(DB_OUTPUTS, 0, 1)

    return bool(data[0] & 0b00000001)


# Функция проверки состояния
def check_status(expected, description):

    time.sleep(DELAY)

    actual = get_motor_status()

    print(f"\n{description}")
    print(f"MotorStart = {actual}")

    if actual == expected:
        print("УСПЕХ")
    else:
        print("ОШИБКА: неожиданное состояние")


try:
    plc.connect(PLC_IP, RACK, SLOT, 102)
    print("Соединение с S7-1200 установлено.")

    # ТЕСТ 1: Двигатель готов, пуск не нажат
    set_inputs(True, False, True)
    time.sleep(DELAY)
    set_inputs(True, False, False)

    check_status(False, "ТЕСТ 1. Исходное состояние")

    # ТЕСТ 2: Нажимаем кнопку ПУСК
    set_inputs(True, True, False)

    check_status(True, "ТЕСТ 2. Нажата кнопка ПУСК")

    # ТЕСТ 3: Отпускаем кнопку ПУСК
    set_inputs(True, False, False)

    check_status(True, "ТЕСТ 3. Проверка самоподхвата")

    # ТЕСТ 4: Нажимаем кнопку СТОП
    set_inputs(True, False, True)

    check_status(False, "ТЕСТ 4. Нажата кнопка СТОП")

    print("\nПроверка завершена.")

except Exception as error:
    print("ОШИБКА:", error)

finally:
    if plc.get_connected():
        # Сбрасываем команды в безопасное
        # исходное состояние учебного стенда
        set_inputs(False, False, True)
        time.sleep(DELAY)
        set_inputs(False, False, False)
        plc.disconnect()
