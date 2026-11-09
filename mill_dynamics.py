
import snap7
import time
import math
import struct

# ==============================================
# 1. ПАРАМЕТРЫ ПОДКЛЮЧЕНИЯ К SIEMENS S7-1200
# ==============================================

# IP-адрес NetToPLCSim
PLC_IP = "127.0.0.1"

# Параметры подключения S7-1200
RACK = 0
SLOT = 1
PORT = 102

# Номера блоков данных
DB_INPUTS = 100
DB_OUTPUTS = 101

# ==============================================
# 2. АДРЕСА ПЕРЕМЕННЫХ В TIA PORTAL
# ==============================================

# DB100 - входные сигналы модели
#
# DB100.DBX4.0 - MotorReady
# DB100.DBX4.1 - StartCmd
# DB100.DBX4.2 - StopCmd
# DB100.DBD6  - MillSpeedRPM
# DB100.DBD10 - MillAngleDeg

# DB101 - выходные команды контроллера
#
# DB101.DBX0.0 - MotorStart

# ==============================================
# 3. ПАРАМЕТРЫ ШАРОВОЙ МЕЛЬНИЦЫ
# ==============================================

# Номинальная скорость барабана, об/мин
NOMINAL_SPEED = 23.7

# Постоянная времени разгона, секунд
ACCEL_TAU = 3.0

# Постоянная времени торможения, секунд
DECEL_TAU = 2.0

# Шаг моделирования, секунд
DT = 0.5

# Продолжительность моделирования, секунд
SIMULATION_TIME = 20.0

# Момент подачи команды остановки
STOP_TIME = 10.0

# Текущая скорость барабана
mill_speed = 0.0

# Угол поворота барабана
mill_angle = 0.0

# Создаем клиент Siemens S7
plc = snap7.client.Client()


# ==============================================
# 4. ФУНКЦИЯ ПЕРЕДАЧИ КОМАНД В КОНТРОЛЛЕР
# ==============================================

def set_inputs(ready, start, stop):

    # Читаем один байт DB100.DBB4
    data = bytearray(
        plc.db_read(DB_INPUTS, 4, 1)
    )

    # Сбрасываем только первые три бита
    # Остальные биты сохраняем
    data[0] &= 0b11111000

    # Бит 0 - готовность двигателя
    if ready:
        data[0] |= 0b00000001

    # Бит 1 - команда ПУСК
    if start:
        data[0] |= 0b00000010

    # Бит 2 - команда СТОП
    if stop:
        data[0] |= 0b00000100

    # Передаем байт в виртуальный ПЛК
    plc.db_write(
        DB_INPUTS,
        4,
        data
    )


# ==============================================
# 5. ЧТЕНИЕ СОСТОЯНИЯ ДВИГАТЕЛЯ
# ==============================================

def get_motor_status():

    # Читаем DB101.DBX0.0
    data = plc.db_read(
        DB_OUTPUTS,
        0,
        1
    )

    # Получаем состояние первого бита
    motor_running = bool(
        data[0] & 0b00000001
    )

    return motor_running


# ==============================================
# 6. МАТЕМАТИЧЕСКАЯ МОДЕЛЬ МЕЛЬНИЦЫ
# ==============================================

def update_mill(motor_running, dt):

    global mill_speed
    global mill_angle

    # Если двигатель включен,
    # заданная скорость равна номинальной
    if motor_running:

        target_speed = NOMINAL_SPEED
        tau = ACCEL_TAU

    # Если двигатель выключен,
    # мельница постепенно замедляется
    else:

        target_speed = 0.0
        tau = DECEL_TAU

    # Коэффициент переходного процесса
    alpha = 1.0 - math.exp(-dt / tau)

    # Расчет скорости вращения
    # по инерционной модели первого порядка
    mill_speed += (
        target_speed - mill_speed
    ) * alpha

    # Перевод скорости из об/мин
    # в градусы за секунду
    angular_speed = mill_speed * 6.0

    # Изменение угла за один шаг
    angle_change = angular_speed * dt

    # Новый угол поворота барабана
    mill_angle = (
        mill_angle + angle_change
    ) % 360.0

    return mill_speed, mill_angle


# ==============================================
# 7. ПЕРЕДАЧА СКОРОСТИ И УГЛА В S7-1200
# ==============================================

def write_mill_parameters(speed, angle):

    # Упаковываем два числа REAL
    # Каждое значение занимает 4 байта
    #
    # DB100.DBD6  - скорость
    # DB100.DBD10 - угол

    data = bytearray(
        struct.pack(">ff", speed, angle)
    )

    # Записываем 8 байт в DB100
    # Начиная с байта 6
    plc.db_write(
        DB_INPUTS,
        6,
        data
    )


# ==============================================
# 8. ГЛАВНАЯ ПРОГРАММА
# ==============================================

try:

    # Подключение к S7-1200
    plc.connect(
        PLC_IP,
        RACK,
        SLOT,
        PORT
    )

    print("Соединение с S7-1200 установлено.")

    # ------------------------------------------
    # ПОДГОТОВКА К ЗАПУСКУ
    # ------------------------------------------

    # Принудительно сбрасываем команду пуска
    set_inputs(False, False, True)

    time.sleep(0.5)

    # Начальные значения модели
    mill_speed = 0.0
    mill_angle = 0.0

    # Передаем начальные параметры в DB100
    write_mill_parameters(
        mill_speed,
        mill_angle
    )

    # Разрешаем пуск двигателя
    set_inputs(True, False, False)

    time.sleep(0.5)

    # Передаем команду ПУСК
    set_inputs(True, True, False)

    time.sleep(0.5)

    # Отпускаем кнопку ПУСК
    set_inputs(True, False, False)

    # Проверяем ответ программы LAD
    if not get_motor_status():
        raise RuntimeError(
            "ПЛК не сформировал MotorStart"
        )

    print("\nНачало моделирования мельницы")
    print("-" * 65)

    # ------------------------------------------
    # ОСНОВНОЙ ЦИКЛ МОДЕЛИРОВАНИЯ
    # ------------------------------------------

    steps = int(SIMULATION_TIME / DT)

    for i in range(steps):

        # Время начала текущего шага
        t_start = i * DT

        # После 10 секунд подаем СТОП
        if t_start >= STOP_TIME and (
            t_start - DT < STOP_TIME
        ):

            print("\nКОМАНДА ОСТАНОВА!")

            set_inputs(
                True,
                False,
                True
            )

            # Даем ПЛК обработать команду
            time.sleep(0.1)

        # Читаем состояние двигателя из DB101
        motor_running = get_motor_status()

        # Рассчитываем скорость и угол
        speed, angle = update_mill(
            motor_running,
            DT
        )

        # --------------------------------------
        # ПЕРЕДАЧА РЕЗУЛЬТАТОВ В S7-1200
        # --------------------------------------

        write_mill_parameters(
            speed,
            angle
        )

        # Отображаем время после шага расчета
        current_time = (i + 1) * DT

        # Выводим рассчитанные параметры
        print(
            f"t={current_time:5.1f} c | "
            f"MotorStart={int(motor_running)} | "
            f"Скорость={speed:6.2f} об/мин | "
            f"Угол={angle:6.1f}° | "
            f"DB100: OK"
        )

        # Интервал между шагами
        time.sleep(DT)

    print("\nМоделирование завершено.")

except Exception as error:

    print("\nОШИБКА:")
    print(error)

finally:

    # ------------------------------------------
    # ЗАВЕРШЕНИЕ МОДЕЛИРОВАНИЯ
    # ------------------------------------------

    if plc.get_connected():

        try:
            # Снимаем готовность и задаем СТОП
            set_inputs(False, False, True)

            time.sleep(0.5)

            # Сбрасываем кнопку остановки
            set_inputs(False, False, False)

            # Отключаем соединение
            plc.disconnect()

            print("Соединение закрыто.")

        except Exception as error:
            print("Ошибка завершения:", error)
            plc.disconnect()
