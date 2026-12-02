cmake_minimum_required(VERSION 3.20)
project(ecosim CXX)

add_executable(test_main tests/test_main.cpp)

enable_testing()
add_test(NAME smoke COMMAND test_main)