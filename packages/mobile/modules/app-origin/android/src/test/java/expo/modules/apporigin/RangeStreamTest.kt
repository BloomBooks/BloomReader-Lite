package expo.modules.apporigin

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class RangeStreamTest {
  @get:Rule val folder = TemporaryFolder()

  private fun file(): File = folder.newFile("video.mp4").apply { writeText("0123456789") }

  @Test
  fun givesTheRangeOnceTheWebViewHasSkippedToItsStart() {
    RangeStream(file(), 6).use { stream ->
      assertEquals(7, stream.available())
      assertEquals(4L, stream.skip(4))
      assertEquals("456", String(stream.readBytes()))
      assertEquals(-1, stream.read())
    }
  }

  @Test
  fun skipsNoFurtherThanTheRangesEnd() {
    RangeStream(file(), 6).use { stream ->
      assertEquals(7L, stream.skip(100))
      assertEquals(0, stream.available())
      assertEquals(-1, stream.read(ByteArray(4)))
    }
  }
}
