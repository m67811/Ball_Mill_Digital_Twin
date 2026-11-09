
import snap7

# Адрес сервера NetToPLCSim
PLC_IP = "127.0.0.1"

# Параметры Siemens S7-1200
RACK = 0
SLOT = 1

# Создаем клиент S7
plc = snap7.client.Client()

try:
    print("Подключение к виртуальному S7-1200...")

    # Устанавливаем соединение через NetToPLCSim
    plc.connect(PLC_IP, RACK, SLOT, 102)

    # Проверяем состояние соединения
    if plc.get_connected():
        print("УСПЕХ! Соединение с S7-1200 установлено.")
    else:
        print("Соединение не установлено.")

except Exception as error:
    print("ОШИБКА подключения:")
    print(error)

finally:
    # Закрываем соединение
    plc.disconnect()
    print("Проверка завершена.")
