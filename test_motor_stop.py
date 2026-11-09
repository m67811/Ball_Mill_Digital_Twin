
import snap7
import time

# Параметры соединения
PLC_IP = "127.0.0.1"
RACK = 0
SLOT = 1

# Создаем S7-клиент
plc = snap7.client.Client()

try:
    # Подключаемся к виртуальному контроллеру
    plc.connect(PLC_IP, RACK, SLOT, 102)
    print("Соединение установлено.")

    # Читаем текущий байт DB100.DBB4
    data = bytearray(plc.db_read(100, 4, 1))

    # Сбрасываем бит 0 (MotorReady = FALSE)
    # Остальные биты не изменяем
    data[0] &= 0b11111110

    # Передаем значение в S7-1200
    plc.db_write(100, 4, data)

    print("MotorReady = FALSE")
    print("Сигнал передан в контроллер.")

    # Ожидаем выполнения цикла OB1
    time.sleep(0.5)

    # Читаем команду двигателя из DB101
    result = plc.db_read(101, 0, 1)

    # Получаем состояние MotorStart
    motor_start = bool(result[0] & 0b00000001)

    print(f"MotorStart = {motor_start}")

    # Проверяем реакцию ПЛК
    if not motor_start:
        print("УСПЕХ! Команда запуска сброшена.")
    else:
        print("ОШИБКА! MotorStart остался TRUE.")

except Exception as error:
    print("ОШИБКА:", error)

finally:
    plc.disconnect()
    print("Проверка завершена.")
