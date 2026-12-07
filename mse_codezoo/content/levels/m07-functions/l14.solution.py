def climb_up():
    turn_left()
    climb()
    turn_right()


def climb_down():
    turn_right()
    climb()
    turn_left()


step(1)
climb_up()
step(2)
climb_down()
step(2)
climb_up()
