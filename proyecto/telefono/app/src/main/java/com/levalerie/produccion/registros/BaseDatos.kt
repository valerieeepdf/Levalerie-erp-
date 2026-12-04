package com.levalerie.produccion.registros

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

/** Registro de producción guardado en el historial local del teléfono. */
@Entity(tableName = "registros")
data class RegistroEntity(
    /** El identificador del reloj es la llave primaria: no puede repetirse. */
    @PrimaryKey val id: String,
    val fechaHora: Long,
    val recetaId: String,
    val receta: String,
    val piezas: Int,
    val merma: Int,
    val duracionSeg: Long,
    val recibidoEn: Long,
)

@Dao
interface RegistroDao {
    @Query("SELECT EXISTS(SELECT 1 FROM registros WHERE id = :id)")
    fun existe(id: String): Boolean

    /** ABORT: si el id ya existe lanza error en lugar de sobrescribir. */
    @Insert(onConflict = OnConflictStrategy.ABORT)
    fun insertar(registro: RegistroEntity)

    @Query("SELECT * FROM registros ORDER BY fechaHora DESC")
    fun observarTodos(): Flow<List<RegistroEntity>>
}

@Database(entities = [RegistroEntity::class], version = 1, exportSchema = false)
abstract class BaseDatos : RoomDatabase() {
    abstract fun registros(): RegistroDao

    companion object {
        @Volatile
        private var instancia: BaseDatos? = null

        fun de(context: Context): BaseDatos = instancia ?: synchronized(this) {
            instancia ?: Room.databaseBuilder(
                context.applicationContext, BaseDatos::class.java, "levalerie_produccion.db",
            ).build().also { instancia = it }
        }
    }
}
