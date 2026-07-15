-- MySQL dump 10.13  Distrib 8.0.19, for Win64 (x86_64)
--
-- Host: localhost    Database: tm
-- ------------------------------------------------------
-- Server version	5.7.29-log

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `gastos_por_codigo`
--

DROP TABLE IF EXISTS `gastos_por_codigo`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `gastos_por_codigo` (
  `ID` int(11) NOT NULL AUTO_INCREMENT,
  `TipoEquipo` int(11) NOT NULL,
  `Codigo` varchar(100) NOT NULL,
  `Gasto` float NOT NULL,
  PRIMARY KEY (`ID`),
  UNIQUE KEY `uq_tipo_equipo_codigo` (`TipoEquipo`,`Codigo`),
  CONSTRAINT `gastos_por_codigo_ibfk_1` FOREIGN KEY (`TipoEquipo`) REFERENCES `tipos_equipos` (`ID`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3742 DEFAULT CHARSET=latin1;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `inconsistencias`
--

DROP TABLE IF EXISTS `inconsistencias`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `inconsistencias` (
  `ID` int(11) NOT NULL AUTO_INCREMENT,
  `Fecha` date NOT NULL,
  `Semana` int(11) NOT NULL,
  `Planta` varchar(50) NOT NULL,
  `Mini` varchar(50) NOT NULL,
  `Turno` varchar(10) NOT NULL,
  `Equipo` varchar(50) NOT NULL,
  `TipoEquipo` varchar(50) NOT NULL,
  `Programado` varchar(50) NOT NULL,
  `Codigo` varchar(20) NOT NULL,
  `Descripcion` text NOT NULL,
  `Horas` float NOT NULL,
  `Asignacion` varchar(50) NOT NULL,
  `Formato` varchar(50) NOT NULL,
  `Revisado` tinyint(1) NOT NULL DEFAULT '0',
  `Tipo` int(11) NOT NULL,
  PRIMARY KEY (`ID`),
  UNIQUE KEY `unique_inconsistencies` (`Fecha`,`Semana`,`Planta`,`Mini`,`Turno`,`Equipo`,`TipoEquipo`,`Programado`,`Codigo`,`Descripcion`(255),`Horas`,`Asignacion`,`Formato`,`Revisado`)
) ENGINE=InnoDB AUTO_INCREMENT=2295088 DEFAULT CHARSET=latin1;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `mapping_turnos`
--

DROP TABLE IF EXISTS `mapping_turnos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `mapping_turnos` (
  `ID` int(11) NOT NULL AUTO_INCREMENT,
  `Planta` varchar(255) NOT NULL,
  `Mini` varchar(255) NOT NULL,
  `SiglasOracle` varchar(50) NOT NULL,
  `SiglasMPd` varchar(50) NOT NULL,
  `Duracion` float DEFAULT NULL,
  `TipoTurno` int(11) DEFAULT NULL,
  PRIMARY KEY (`ID`)
) ENGINE=InnoDB AUTO_INCREMENT=131 DEFAULT CHARSET=latin1;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `tipos_equipos`
--

DROP TABLE IF EXISTS `tipos_equipos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tipos_equipos` (
  `ID` int(11) NOT NULL AUTO_INCREMENT,
  `TipoEquipo` varchar(100) NOT NULL,
  `GastoDefault` float NOT NULL DEFAULT '1000',
  PRIMARY KEY (`ID`),
  UNIQUE KEY `TipoEquipo` (`TipoEquipo`)
) ENGINE=InnoDB AUTO_INCREMENT=12 DEFAULT CHARSET=latin1;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `tm_uptime`
--

DROP TABLE IF EXISTS `tm_uptime`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tm_uptime` (
  `ID` int(11) NOT NULL AUTO_INCREMENT,
  `Fecha` date NOT NULL,
  `Semana` int(11) NOT NULL,
  `Planta` varchar(50) NOT NULL,
  `Mini` varchar(50) NOT NULL,
  `Turno` varchar(10) NOT NULL,
  `Equipo` varchar(50) NOT NULL,
  `TipoEquipo` varchar(50) NOT NULL,
  `Programado` varchar(50) NOT NULL,
  `Codigo` varchar(20) NOT NULL,
  `Descripcion` text NOT NULL,
  `Horas` float NOT NULL,
  `Asignacion` varchar(50) NOT NULL,
  `Formato` varchar(50) NOT NULL,
  `HoraSolucionado` float NOT NULL,
  `Uptime` float(10,4) NOT NULL,
  PRIMARY KEY (`ID`,`Planta`)
) ENGINE=InnoDB AUTO_INCREMENT=2847456 DEFAULT CHARSET=latin1
/*!50500 PARTITION BY LIST  COLUMNS(Planta)
(PARTITION p_chihuahua VALUES IN ('Chihuahua') ENGINE = InnoDB,
 PARTITION p_salamanca VALUES IN ('Salamanca') ENGINE = InnoDB,
 PARTITION p_mexicali VALUES IN ('Mexicali') ENGINE = InnoDB,
 PARTITION p_pisos VALUES IN ('Pisos') ENGINE = InnoDB,
 PARTITION p_san_jose_1 VALUES IN ('San Jose 1') ENGINE = InnoDB,
 PARTITION p_san_luis_potosi VALUES IN ('San Luis Potosi') ENGINE = InnoDB,
 PARTITION p_refractarios VALUES IN ('Refractarios') ENGINE = InnoDB,
 PARTITION p_azulejos VALUES IN ('Azulejos') ENGINE = InnoDB,
 PARTITION p_azulejos_wm VALUES IN ('Azulejos W M') ENGINE = InnoDB,
 PARTITION p_san_jose_2 VALUES IN ('San Jose 2') ENGINE = InnoDB,
 PARTITION p_luw VALUES IN ('LUW') ENGINE = InnoDB,
 PARTITION p_mosaicos VALUES IN ('Mosaicos') ENGINE = InnoDB) */;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-04-30  7:42:40
